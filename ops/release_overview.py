#!/usr/bin/env python3
"""Imnormal の体験談一覧、ホーム、詳細の静的ファイル5件を更新する。Linux / Python 3.7 以上。
既定では確認だけ。--apply で対象を照合してから更新。--rollback で元の版へ戻す。
配信中プロセスと同じ一般ユーザー専用。root・sudo 不要。秘密鍵、AWS API、DB は使わない。
"""
import argparse
import fcntl
import hashlib
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

REVISION = '586df1b1ca17f11f39149ebb17cd947e4f138587'
MANIFEST = {
    "Career_overview.html": [
        "8ef10bce1cace593abc4e6eccb548c6deb79a603d420a8aedabfa4ebf7a6a7c6",
        "ebadcdcd6495d3568013d12b31466afa812a3c376c8413e2692674a0ce9425e2"
    ],
    "Home.html": [
        "72f6cba2b476875a7e5c0d129473af16f3a967d6cdbdc73aaf08335b74e07742",
        "1b361391b5b36249e20c69f85aec3a7d58627a01ba585c0c4fa1e1290e73c4c1"
    ],
    "css/career_overview.css": [
        "78ca52f60710eb20518e1f2b434e1f00d5555fdfeae46e0ac87908349432e3ee",
        "c99cf73b0d2177348dd9ea0af3fc1673f164b091bddc7f7cb823ba69757acc50"
    ],
    "js/career_detail.js": [
        "d0073bc35d3871fde0e4d645a37ada12e8007d7750f9446ad22ad6623fb354f6",
        "84b8872e51bd7bd4a2525c3d61ba4fddde94fe468359bc3c9df71c4774045cfd"
    ],
    "js/career_overview.js": [
        "975109ad1781e4140455f74a183d918189c000d8e6201b48fff17328e8f50d55",
        "cbbf9b35091da87f6ebb48cbb1ba9e49f59d57a4920aad2500ba770d76300111"
    ]
}
ALLOWED = frozenset([
    "Career_overview.html",
    "Home.html",
    "css/career_overview.css",
    "js/career_detail.js",
    "js/career_overview.js"
])
QUERIES = {
    "css/career_overview.css": [
        "?v=20261214-2",
        "?v=20261228-2"
    ],
    "js/career_detail.js": [
        "?v=20261228-3",
        "?v=20261228-3"
    ],
    "js/career_overview.js": [
        "?v=20261228-1",
        "?v=20261228-2"
    ]
}


def valid_manifest():
    if not ALLOWED or not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch("[0-9a-f]{40}", REVISION):
        return False
    if set(QUERIES) != {name for name in ALLOWED if name.endswith(('.css','.js'))}:
        return False
    for values in QUERIES.values():
        if len(values) != 2 or any(not re.fullmatch(r'\?v=[A-Za-z0-9._-]+', q) for q in values):
            return False
    for name, pair in MANIFEST.items():
        if not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]:
            return False
        for value in pair:
            if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
                return False
    return True
PORT = None
HOST = 'www.imnormal.jp'
# CSS・JS を先に配置し、一覧、本体への入口の順に切り替える。
ORDER = sorted(ALLOWED, key=lambda s: (s.endswith('.html'), s == 'Home.html', s))
RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024
PRESERVE_0775 = frozenset(n for n in ALLOWED if n.endswith(('.html', '.css', '.js')))

class Stop(Exception):
    pass

def report(*items, **kwargs):
    try:
        print(*items, **kwargs)
    except OSError:
        pass

def require(ok, why):
    if not ok:
        raise Stop(why)

def sha(payload):
    return hashlib.sha256(payload).hexdigest()

def directory_ok(path):
    st = path.lstat()
    folder = path.name if path.name in ('css', 'js') else '作業ディレクトリ'
    require(stat.S_ISDIR(st.st_mode) and path.resolve(strict=True) == path,
            folder + ' が実ディレクトリではありません。')
    require(st.st_uid == os.geteuid(),
            folder + ' の所有者が実行ユーザーと異なります。sudo で再実行しないでください。')
    require(not st.st_mode & 0o022 and os.access(path, os.W_OK | os.X_OK),
            folder + ' の権限を確認してください。モード ' + format(stat.S_IMODE(st.st_mode),'04o'))

def web_root():
    # このホストの FastAPI の待ち受けに限定。環境変数やコマンドラインは出力しない。
    require(shutil.which('ss') is not None, '配信プロセスの確認に必要な ss がありません。')
    p = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True, timeout=8, text=True)
    require(p.returncode == 0, '待ち受けの確認に失敗しました。ss 終了コード ' + str(p.returncode))
    pids = set(re.findall(r'pid=(\d+)',p.stdout))
    require(pids, '配信プロセスを特定できません。Imnormal の実行ユーザーと待ち受けポートを確認してください。')
    roots = {Path('/proc',pid,'cwd').resolve(strict=True) for pid in pids}
    require(len(roots) == 1, '配信プロセスの作業場所を特定できません。')
    root = roots.pop()
    require((root/'main.py').is_file() and not (root/'main.py').is_symlink() and
            (root/'scripts/career_detail.py').is_file(), 'Imnormal の配信元を確認できません。')
    return root

def permissions(path):
    """更新・復元でアクセス範囲が変わらないことを比較する。"""
    st = path.lstat()
    acl_name = 'system.posix_acl_access'
    acl = (os.getxattr(path, acl_name, follow_symlinks=False)
           if acl_name in os.listxattr(path, follow_symlinks=False) else None)
    return st.st_uid, st.st_gid, stat.S_IMODE(st.st_mode), acl

def read_file(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    mode = stat.S_IMODE(st.st_mode)
    label = ' ' + path.name + ' モード ' + format(mode,'04o')
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, '所有者とリンクを保護するため、単独の通常ファイルだけを更新できます。' + label)
    require(st.st_uid == os.geteuid(), '所有者が実行ユーザーと異なります。sudo で再実行しないでください。' + label)
    require(st.st_size <= LIMIT, 'サイズ上限を超えています。' + label)
    # 元から 0775 の静的ファイルだけを同一権限で保存。退避・復元・一時コピーも同一条件。
    parent = path.parent
    if parent.name.startswith('.ui-update-'):
        parent = parent.parent
    key = parent.name + '/' + path.name if parent.name in ('css', 'js') else path.name
    legacy_file = mode == 0o775 and key in PRESERVE_0775
    require(legacy_file or mode == 0o664 or (mode & 0o7133) == 0,
            '対象外のファイル権限です。' + label)
    require(st.st_gid in {os.getegid(), *os.getgroups()}, '元の所有グループを維持できません。' + label)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        require('security.capability' not in os.listxattr(fd),
                '拡張権限付きのファイルは更新できません。' + label)
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    if legacy_file:
        require(sha(data) in MANIFEST[key] and b'\x00' not in data,
                '基準版または候補版に一致しない静的ファイルです。' + label)
        content = data.decode('utf-8-sig').lstrip()
        require(content and not content.startswith('#!') and
                (not key.endswith('.html') or content.lower().startswith('<!doctype html>')),
                '静的ファイルの形式が異なります。' + label)
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def inspect(root):
    states = {}
    for parent in {root} | {(root / name).parent for name in ORDER}:
        directory_ok(parent)
    unexpected = []
    blocked = []
    for name in ORDER:
        try:
            actual = file_hash(root/name)
        except Stop as exc:
            blocked.append(str(exc))
            continue
        except OSError as exc:
            blocked.append('照合できません。 ' + name + ' ' + type(exc).__name__)
            continue
        if actual not in MANIFEST[name]:
            unexpected.append(name)
        else:
            states[name] = MANIFEST[name].index(actual)
    if unexpected:
        blocked.append('基準版と異なるファイルあり。上書きしません。 ' + ', '.join(unexpected))
    require(not blocked, ' / '.join(blocked))
    return states

def request(url, local=False):
    expected = b'200'
    field = '%{content_type}'
    cmd = ['curl','-q','--proto','=https','--noproxy','*','--silent',
           '--max-time','15','--connect-timeout','6','--max-filesize',str(LIMIT),
           '--header','Cache-Control: no-cache','-w','\n%{http_code} ' + field]
    if local:
        cmd.extend(['--resolve', HOST+':443:127.0.0.1'])
    # GETの一時障害だけを再試行。証明書エラーやファイル内容の不一致は再試行しない。
    origin = '配信元' if local else ('GitHub' if url.startswith(RAW) else '公開URL')
    delays = (0, 1, 2, 4) if origin == 'GitHub' else (0, 1)
    for delay in delays:
        if delay:
            time.sleep(delay)
        p = subprocess.run(cmd+[url],capture_output=True,timeout=18)
        content,sep,result = p.stdout.rpartition(b'\n')
        code = result[:3] if sep and result[:3].isdigit() else b'000'
        if p.returncode == 0 and code == expected:
            break
        if p.returncode not in (6,7,18,28,52,55,56) and not (
            p.returncode == 0 and code in (b'408',b'429',b'500',b'502',b'503',b'504')
        ):
            break
    require(p.returncode == 0 and sep and len(content)<=LIMIT and result.startswith(expected + b' '),
            origin + 'からHTTPSで取得できません。 ' + url.split('/')[2] + ' / ' + url.rsplit('/',1)[-1]
            + ' HTTP ' + code.decode('ascii') + ' curl ' + str(p.returncode))
    return content, result[4:].split(b';')[0].lower()

def candidate(name):
    content, _ = request(RAW+name)
    require(sha(content)==MANIFEST[name][1], 'GitHub の内容が候補版と異なります。 '+name)
    return content

def smoke(version, local):
    # ローカル Nginx もホスト名と TLS 証明書を検証する。ログインや申込は行わない。
    types = {'.html':(b'text/html',),'.css':(b'text/css',),'.js':(b'text/javascript',b'application/javascript',b'application/x-javascript')}
    for name in ORDER:
        # 通常URLに加えて、各画面が実際に読むバージョン付きURLも検証する。
        for suffix in (['', QUERIES[name][version]] if name in QUERIES else ['']):
            content, mime = request('https://'+HOST+'/'+name+suffix, local)
            require(mime in types[Path(name).suffix] and sha(content)==MANIFEST[name][version],
                    ('配信元' if local else '公開URL')+'の内容または種類が一致しません。 '+name+suffix)

def private_dir(path):
    path.mkdir(mode=0o700,exist_ok=True)
    private_dir_check(path)

def private_dir_check(path):
    directory_ok(path)
    require(not path.lstat().st_mode & 0o077, '退避先または一時ディレクトリの公開範囲を確認してください。')

def sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def make_backup(root,backup):
    for name in ORDER:
        path = backup/name
        if path.parent != backup:
            private_dir(path.parent)
        if file_hash(path) == '':
            require(file_hash(root/name)==MANIFEST[name][0], '退避前に対象が変わりました。')
            shutil.copy2(root/name,path,follow_symlinks=False)
            group = (root/name).lstat().st_gid
            if path.lstat().st_gid != group:
                os.chown(path, -1, group, follow_symlinks=False)
            with path.open('rb') as fd:
                os.fsync(fd.fileno())
        require(file_hash(path)==MANIFEST[name][0] and permissions(root/name)==permissions(path),
                '退避の照合に失敗。 '+name)

    for folder in { (backup/p).parent for p in ORDER }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def restore_sources(backup):
    private_dir_check(backup.parent)
    private_dir_check(backup)
    for name in ORDER:
        if (backup/name).parent != backup:
            private_dir_check((backup/name).parent)
        require(file_hash(backup/name)==MANIFEST[name][0], '元の版を確認できません。 '+name)

def write_one(root,name,data,source,dest,meta):
    path = root/name
    directory_ok(path.parent)
    require(sha(data)==MANIFEST[name][dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.ui-update-') as stage:
        private_dir_check(Path(stage))
        temp=Path(stage)/path.name
        fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            st=meta.lstat()
            if st.st_gid != os.fstat(f.fileno()).st_gid:
                os.fchown(f.fileno(), -1, st.st_gid)
            shutil.copystat(meta,temp,follow_symlinks=False)
            if dest == 1:
                os.utime(temp,None)
            os.fsync(f.fileno())
        require(permissions(temp)==permissions(meta)==permissions(path),
                '元の所有者・権限を維持できません。 '+name)
        require(file_hash(temp)==MANIFEST[name][dest] and file_hash(path)==MANIFEST[name][source],
                '配置直前の照合に失敗。 '+name)
        os.replace(temp,path)
    sync_dir(path.parent)

def rollback(root,backup):
    states=inspect(root)
    restore_sources(backup)
    for name in reversed(ORDER):
        if states[name] == 1:
            old = backup/name
            write_one(root,name,read_file(old),1,0,old)
    require(set(inspect(root).values())=={0}, '復元後の照合に失敗。')

def recover(root,backup):
    previous = {sig:signal.signal(sig,signal.SIG_IGN)
                for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
    try:
        rollback(root,backup)
        report(f'RESTORED  元の{len(ORDER)}ファイルへの復元を確認しました。',flush=True)
        smoke(0,True)
        smoke(0,False)
        report('ROLLBACK_OK  元の配信内容を確認しました。')
    except BaseException as exc:
        report('要確認  復元または復元後の配信を確認できません。退避を保持しています。', str(exc) if isinstance(exc,Stop) else type(exc).__name__)
        raise Stop('自動再実行を中止してください。')
    finally:
        for sig,old in previous.items():
            signal.signal(sig,old)

def deploy(root,backup,states):
    require(set(states.values())=={0},'新旧の混在を検出しました。配備を停止します。')
    report('基準版を確認。配信元と公開URLを照合しています。',flush=True)
    smoke(0,True)
    smoke(0,False)
    package={n:candidate(n) for n in ORDER}
    require(web_root()==root and inspect(root)==states,'配信元が変わりました。')
    make_backup(root,backup)
    require(inspect(root)==states,'退避後の照合に失敗。')
    report(f'画面{len(ORDER)}件の取得、照合、更新前の退避が完了。',flush=True)
    try:
        for name in ORDER:
            write_one(root,name,package[name],0,1,backup/name)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    report(f'DEPLOY_OK  {REVISION[:7]}  {len(ORDER)}件のファイルと配信元・公開URLの確認が完了しました。')

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(len(ORDER)==len(ALLOWED) and set(ORDER)==ALLOWED and valid_manifest(),'照合表が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        states=inspect(root)
        report('Imnormal ' + REVISION[:7] + '  基準版',list(states.values()).count(0),'候補版',sum(states.values()),flush=True)
        if action=='check':
            require(len(set(states.values()))==1,'基準版と候補版が混在しています。')
            smoke(states[ORDER[0]],True)
            smoke(states[ORDER[0]],False)
            report('CHECK_OK  変更はありません。')
            return
        if action=='apply' and set(states.values())=={1}:
            smoke(1,True)
            smoke(1,False)
            report('ALREADY_OK  配備済み。変更はありません。')
            return
        if action=='rollback' and set(states.values())=={0}:
            report('BASE_OK  既に元の版です。')
            return
        home=Path.home().resolve(strict=True)
        directory_ok(home)
        safe=home/'.imnormal-ui-backups'
        require(root!=home and root not in home.parents and safe not in root.parents and safe != root,
                '退避先が配信元と重なっています。')
        backup=safe/REVISION
        if action=='rollback':
            private_dir_check(safe)
            private_dir_check(backup)
            recover(root,backup)
        else:
            private_dir(safe)
            private_dir(backup)
            deploy(root,backup,states)
    finally:
        os.close(handle)

def interrupted(signum, frame):
    raise Stop('処理を中断しました。')

if __name__=='__main__':
    report('実行環境', sys.platform, 'Python', sys.version.split()[0], flush=True)
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('--port', type=int, required=True, help='このホストで FastAPI が待ち受けているポート')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='基準版に一致した場合に画面だけを更新')
    mode.add_argument('--rollback', action='store_true', help='退避した基準版に復元')
    args=parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('ポート番号を確認してください。')
    PORT=args.port
    for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):
        signal.signal(sig,interrupted)
    try:
        run('apply' if args.apply else 'rollback' if args.rollback else 'check')
    except (Exception,KeyboardInterrupt) as exc:
        report('STOP ', str(exc) if isinstance(exc,Stop) else '照合・権限・通信を確認してください。 '+type(exc).__name__)
        sys.exit(1)
