#!/usr/bin/env python3
"""Imnormal の画面だけを一度更新する。Linux / Python 3.7 以上。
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

REVISION = '387daf0c4cfb1309dfaf8c30878163f9f16340c1'
MANIFEST = {
    "Career_detail.html": [
        "26c63b2b395c261e165f5eb14e2af9e0caef9c537bb2413c973d7069e59bdb7a",
        "27664b469cd2aa897c61afb711fa0d837fadb8defd2c816aa4a7fdace3825f0a"
    ],
    "Career_overview.html": [
        "e6082400875788a3a476ecc629a7c6929bf7c4d2979265561cb61799480d2e83",
        "7400067773640a4d37cc90ac082d788a48b1b274eff16107738229a739688fef"
    ],
    "Home.html": [
        "835285a45aaf2cb3be09f10702e116f85185533337bc4bbb3aa9b5148a86d8ee",
        "04c2c3a5bf6c9415482943b7724c12756349e8eb202ff8ea38dded202e64fda0"
    ],
    "Login.html": [
        "d1a6e05434a3d236b4bfed4b5d2b3606f5da280246a037d9f8995a76fbf83e20",
        "e9eaa29eabcafc095aa1e444e963d7d44db710ef61e662046b13d606582823ff"
    ],
    "Mypage.html": [
        "e395273e159cf15fc462d0b8032e3dc0f07b3b596aa56721b08388a3c81c29ac",
        "2a839dc81a2492760bc9e614785a2e4e91fbb8837453e4ee00adb10c8883fdbf"
    ],
    "Register.html": [
        "6d6fc8f32eef50228246236ae33854e4159c606b9da12a72e445ac27ebb8e71a",
        "f4476dab93dc613e67b89e04ec816ebfceefac72cf2a66b75dc53155c3fdd29d"
    ],
    "css/imnormal-journal.css": [
        "40e85780255bf4441a573741ea3b8155c51d3c9940cc9d44130a29c7138bd0d4",
        "0b6b0b9d367fb062aa73c334410e856387d266609dd9e2ff70747594c50c70cd"
    ],
    "css/mypage.css": [
        "c7307a4d5504af36bee3f6cbf0457f85c47fd2c5d07e67aec110018b8ded02aa",
        "f52631caa83a3a0ab60896595d3b013c4549a6ef8ae40d001b59730e4382ac7c"
    ],
    "js/career_detail.js": [
        "24c8f5f593cf46173b8ad2eff9b27b4e95277889d66141066b5ac9d740bb2ffb",
        "e647f0d5086f4ef9ada8da37473c1944b2cc27e213e6a7d09565bf5ee976467d"
    ],
    "js/career_journey.js": [
        "90bbe480fe61647cc7a3b196e4d384741de293b0e5536f40efced2fd0ad00477",
        "ff894fa97fe2780f3e65ceff7bce163cc1bbaeb363d7acef7b2952539a0d71b4"
    ],
    "js/career_overview.js": [
        "8e7a39d17873c091781e3d6d9c82bd0adf54002e12ec443031b091fc893afa28",
        "975109ad1781e4140455f74a183d918189c000d8e6201b48fff17328e8f50d55"
    ]
}

NEW = set()
ALLOWED = {
    "Home.html", "Career_overview.html", "Career_detail.html", "Register.html", "Login.html", "Mypage.html",
    "css/imnormal-journal.css", "css/mypage.css",
    "js/career_detail.js", "js/career_journey.js", "js/career_overview.js",
}


def valid_manifest():
    if not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch("[0-9a-f]{40}", REVISION):
        return False
    for name, pair in MANIFEST.items():
        if not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]:
            return False
        if name in NEW and pair[0] != "":
            return False
        for value in pair[1:] if name in NEW else pair:
            if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
                return False
    return True
PORT = None
HOST = 'www.imnormal.jp'
# 共通の経歴表示を先に配置し、更新されたファイルを参照する HTML は最後に切り替える。
ORDER = sorted(ALLOWED, key=lambda s: (s.endswith('.html'), s != 'js/career_journey.js', s == 'Home.html', s))
MYPAGE = 'https://' + HOST + '/Mypage.html'
LOGIN = 'https://' + HOST + '/Login.html'
RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024
PRESERVE_0775 = frozenset({'Home.html', 'Career_overview.html', 'Mypage.html', 'css/mypage.css'})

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
    # 0775 は既存の対象4件だけ。退避先と置換直前の一時コピーにも同じ条件を適用。
    parent = path.parent
    if parent.name.startswith('.ui-update-'):
        parent = parent.parent
    key = 'css/' + path.name if parent.name == 'css' else path.name
    legacy_file = mode == 0o775 and key in PRESERVE_0775
    require(legacy_file or mode == 0o664 or (mode & 0o7133) == 0,
            '対象外のファイル権限です。' + label)
    require(st.st_gid in {os.getegid(), *os.getgroups()}, '元の所有グループを維持できません。' + label)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        if legacy_file:
            require('security.capability' not in os.listxattr(fd),
                    '拡張権限付きのファイルは更新できません。' + label)
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    if legacy_file:
        css = key == 'css/mypage.css'
        prefix = b'/*' if css else b'<!DOCTYPE html>'
        require(sha(data) in MANIFEST[key] and data.startswith(prefix) and b'\x00' not in data,
                '基準版または候補版と一致しない' + ('CSS' if css else 'HTML') + 'です。' + label)
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def inspect(root):
    states = {}
    for parent in [root,root/'css',root/'js']:
        directory_ok(parent)
    unexpected = []
    blocked = []
    for name in ORDER:
        try:
            actual = file_hash(root/name)
            if name in NEW and actual:
                require(stat.S_IMODE((root/name).lstat().st_mode) == 0o644,
                        '新規配置ファイルの権限が異なります。 ' + name)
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
    # ゲストのマイページは転送をたどらず、最初の応答と転送先を確認する。
    # GitHub のファイル取得は通常の 200 と SHA-256 の照合を行う。
    guest = url == MYPAGE
    expected = b'307' if guest else b'200'
    field = '%{redirect_url}' if guest else '%{content_type}'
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
    if guest:
        require(result[4:] == LOGIN.encode('ascii'), origin + 'のマイページの転送先が異なります。')
        return content, b'guest-login-redirect'
    return content, result[4:].split(b';')[0].lower()

def candidate(name):
    content, _ = request(RAW+name)
    require(sha(content)==MANIFEST[name][1], 'GitHub の内容が候補版と異なります。 '+name)
    return content

def smoke(version, local):
    # ローカル Nginx もホスト名と TLS 証明書を検証する。ログインや申込は行わない。
    types = {'.html':(b'text/html',),'.css':(b'text/css',),'.js':(b'text/javascript',b'application/javascript',b'application/x-javascript')}
    for name in ORDER:
        if not MANIFEST[name][version]:
            continue
        content, mime = request('https://'+HOST+'/'+name, local)
        if name == 'Mypage.html':
            # HTML 本体は配信元の inspect で照合。認証情報は送信しない。
            require(mime == b'guest-login-redirect', 'マイページのログイン転送を確認できません。')
            continue
        require(mime in types[Path(name).suffix] and sha(content)==MANIFEST[name][version],
                ('配信元' if local else '公開URL')+'の内容または種類が一致しません。 '+name)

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
        if name in NEW:
            continue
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

    for folder in { (backup/p).parent for p in ORDER if p not in NEW }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def restore_sources(backup):
    private_dir_check(backup.parent)
    private_dir_check(backup)
    for name in ORDER:
        if name not in NEW:
            if (backup/name).parent != backup:
                private_dir_check((backup/name).parent)
            require(file_hash(backup/name)==MANIFEST[name][0], '元の版を確認できません。 '+name)

def write_one(root,name,data,source,dest,meta):
    path = root/name
    directory_ok(path.parent)
    if not MANIFEST[name][dest]:
        require(name in NEW and file_hash(path)==MANIFEST[name][source], '復元対象に別の変更があります。 '+name)
        path.unlink()
        sync_dir(path.parent)
        return
    require(sha(data)==MANIFEST[name][dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.ui-update-') as stage:
        private_dir_check(Path(stage))
        temp=Path(stage)/path.name
        fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            if meta is not None:
                st=meta.lstat()
                if st.st_gid != os.fstat(f.fileno()).st_gid:
                    os.fchown(f.fileno(), -1, st.st_gid)
                shutil.copystat(meta,temp,follow_symlinks=False)
                if dest == 1:
                    os.utime(temp,None)
            else:
                os.fchmod(f.fileno(),0o644)
            os.fsync(f.fileno())
        if meta is not None:
            require(permissions(temp)==permissions(meta)==permissions(path),
                    '元の所有者・権限を維持できません。 '+name)
        else:
            require(stat.S_IMODE(temp.lstat().st_mode)==0o644, '新規ファイルの権限を確認できません。 '+name)
        require(file_hash(temp)==MANIFEST[name][dest] and file_hash(path)==MANIFEST[name][source],
                '配置直前の照合に失敗。 '+name)
        if MANIFEST[name][source]:
            os.replace(temp,path)
        else:
            os.link(temp,path)
    sync_dir(path.parent)

def rollback(root,backup):
    states=inspect(root)
    restore_sources(backup)
    for name in reversed(ORDER):
        if states[name] == 1:
            old = None if name in NEW else backup/name
            write_one(root,name,read_file(old) if old else None,1,0,old)
    require(set(inspect(root).values())=={0}, '復元後の照合に失敗。')

def recover(root,backup):
    previous = {sig:signal.signal(sig,signal.SIG_IGN)
                for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
    try:
        rollback(root,backup)
        report('RESTORED  元の11ファイルへの復元を確認しました。',flush=True)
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
    report('画面11件の取得、照合、更新前の退避が完了。',flush=True)
    try:
        for name in ORDER:
            write_one(root,name,package[name],0,1,None if name in NEW else backup/name)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    report('DEPLOY_OK  ' + REVISION[:7] + '  11件のファイルと配信元・公開URLの確認が完了しました（マイページはログイン転送を確認）。')

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(len(ORDER)==11 and not NEW and valid_manifest(),'照合表が不正です。')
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
