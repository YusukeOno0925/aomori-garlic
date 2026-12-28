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

REVISION = '909cee40261d314a7e017d8e10feceaf6c4863fa'
MANIFEST = {
    "Career_detail.html": [
        "27664b469cd2aa897c61afb711fa0d837fadb8defd2c816aa4a7fdace3825f0a",
        "1638166d52981a23b3c25491495acf7b73b4c174044c3945ab87ac4f46fb20ec"
    ],
    "Career_overview.html": [
        "7400067773640a4d37cc90ac082d788a48b1b274eff16107738229a739688fef",
        "8ef10bce1cace593abc4e6eccb548c6deb79a603d420a8aedabfa4ebf7a6a7c6"
    ],
    "Home.html": [
        "04c2c3a5bf6c9415482943b7724c12756349e8eb202ff8ea38dded202e64fda0",
        "72f6cba2b476875a7e5c0d129473af16f3a967d6cdbdc73aaf08335b74e07742"
    ],
    "Login.html": [
        "e9eaa29eabcafc095aa1e444e963d7d44db710ef61e662046b13d606582823ff",
        "e25886a079689f4493e42aaf112e544bd2f8dd49ac1fcd70714e1f7ff3ff8862"
    ],
    "Mypage.html": [
        "2a839dc81a2492760bc9e614785a2e4e91fbb8837453e4ee00adb10c8883fdbf",
        "af462532637844daa2970fc157f388961dd8ad8d0a53d601855c3c8fabf9249d"
    ],
    "Register.html": [
        "f4476dab93dc613e67b89e04ec816ebfceefac72cf2a66b75dc53155c3fdd29d",
        "8252e7b9ff26b2ae326775481c4b6a3aad45e34b62b889812ce10063aa1123f5"
    ],
    "css/mypage.css": [
        "f52631caa83a3a0ab60896595d3b013c4549a6ef8ae40d001b59730e4382ac7c",
        "577e537201dc6728628eeeb461038adfad1f81622b29018e3324500fd12d7e40"
    ],
    "js/career_detail.js": [
        "e647f0d5086f4ef9ada8da37473c1944b2cc27e213e6a7d09565bf5ee976467d",
        "d0073bc35d3871fde0e4d645a37ada12e8007d7750f9446ad22ad6623fb354f6"
    ],
    "js/career_return.js": [
        "a7f7258568db3fecdd893544bd195ade8ced611592551838d3d509d1bbc435c6",
        "749ac0cee143937918455d5ea61b4ff86496c68a0f7447934441a24a1a6e941d"
    ],
    "js/mypage.js": [
        "1c7b6a1a2af8e045385dd5d290107890be32bbdad3aa59d5e78543587c107d59",
        "963944ab30820f1dba96961ffe5bca8e9ef262b4a25967414a968df677a761ad"
    ],
    "js/register.js": [
        "c96af865db2f9d39949b10d1a3125f686b7d47d05768d17e85a9d2ff843988c4",
        "10e09d5a4ce73066831ff717af7988a6db2969c10c3a32a244de23de689c71c4"
    ],
    "js/session.js": [
        "bcdfec0b4cd63ae70c358747ebe4334ef045c24d0135a2f5091262bd88da268f",
        "804d71b1cc7367eee05fe63e60d4cd1eea91a25505b3b88e9538097655c279ed"
    ],
    "js/similar-stories.js": [
        "93244f01077375877ac8697f10c563d07acc507fa8edf1776792fc7faf74d811",
        "6ed50239be660b377bc07daf0051f7ec6883577b5765da0a8a9db178fb85ca94"
    ]
}
PREVIOUS = {
    "Career_detail.html": "1638166d52981a23b3c25491495acf7b73b4c174044c3945ab87ac4f46fb20ec",
    "Career_overview.html": "8ef10bce1cace593abc4e6eccb548c6deb79a603d420a8aedabfa4ebf7a6a7c6",
    "Home.html": "72f6cba2b476875a7e5c0d129473af16f3a967d6cdbdc73aaf08335b74e07742",
    "Login.html": "e25886a079689f4493e42aaf112e544bd2f8dd49ac1fcd70714e1f7ff3ff8862",
    "Mypage.html": "165990eeb1b743ceda219be0cad3490a48ed2ec604d72ad27903adc312d95f5f",
    "Register.html": "8252e7b9ff26b2ae326775481c4b6a3aad45e34b62b889812ce10063aa1123f5",
    "css/mypage.css": "aabbd504fe79820da1b162027f91f689562fa6987e6f06db236b463f7908974a",
    "js/career_detail.js": "d0073bc35d3871fde0e4d645a37ada12e8007d7750f9446ad22ad6623fb354f6",
    "js/career_return.js": "749ac0cee143937918455d5ea61b4ff86496c68a0f7447934441a24a1a6e941d",
    "js/mypage.js": "67720d1a6177281c527aff2b8f45975d18b4dc1d32e5f9096cdf473ff2e9fa51",
    "js/register.js": "10e09d5a4ce73066831ff717af7988a6db2969c10c3a32a244de23de689c71c4",
    "js/session.js": "804d71b1cc7367eee05fe63e60d4cd1eea91a25505b3b88e9538097655c279ed",
    "js/similar-stories.js": "6ed50239be660b377bc07daf0051f7ec6883577b5765da0a8a9db178fb85ca94"
}
ALLOWED = frozenset([
    "Career_detail.html",
    "Career_overview.html",
    "Home.html",
    "Login.html",
    "Mypage.html",
    "Register.html",
    "css/mypage.css",
    "js/career_detail.js",
    "js/career_return.js",
    "js/mypage.js",
    "js/register.js",
    "js/session.js",
    "js/similar-stories.js"
])


def valid_manifest():
    if not ALLOWED or not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch("[0-9a-f]{40}", REVISION):
        return False
    for name, pair in MANIFEST.items():
        if not isinstance(pair, list) or len(pair) != 2 or pair[0] == pair[1]:
            return False
        for value in pair:
            if not isinstance(value, str) or not re.fullmatch("[0-9a-f]{64}", value):
                return False
    return set(PREVIOUS) == ALLOWED and all(re.fullmatch('[0-9a-f]{64}', v) for v in PREVIOUS.values())
PORT = None
HOST = 'www.imnormal.jp'
# 共通の復帰処理を先に配置し、CSS・JS を参照する HTML は最後に切り替える。
ORDER = sorted(ALLOWED, key=lambda s: (s.endswith('.html'), s != 'js/career_return.js', s == 'Home.html', s))
MYPAGE = 'https://' + HOST + '/Mypage.html'
LOGIN = 'https://' + HOST + '/Login.html'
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
        require(sha(data) in (*MANIFEST[key], PREVIOUS[key]) and b'\x00' not in data,
                '基準版または候補版に一致しない静的ファイルです。' + label)
        content = data.decode('utf-8-sig').lstrip()
        require(content and not content.startswith('#!') and
                (not key.endswith('.html') or content.lower().startswith('<!doctype html>')),
                '静的ファイルの形式が異なります。' + label)
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def previous_release(folder, private=False):
    # de30f91 は全13件が同じ版と一致したときだけ、置換元または復元元として認める。
    if all(PREVIOUS[n] == MANIFEST[n][1] for n in ORDER):
        return False
    for parent in {folder} | {(folder / n).parent for n in ORDER}:
        (private_dir_check if private else directory_ok)(parent)
    return all(file_hash(folder/n) == PREVIOUS[n] for n in ORDER)

def use_previous():
    for name in ORDER:
        MANIFEST[name] = [PREVIOUS[name], MANIFEST[name][1]]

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
        elif MANIFEST[name][0] != MANIFEST[name][1]:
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
        if states.get(name) == 1:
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
    package={n:candidate(n) for n in states}
    require(web_root()==root and inspect(root)==states,'配信元が変わりました。')
    make_backup(root,backup)
    require(inspect(root)==states,'退避後の照合に失敗。')
    report(f'画面{len(ORDER)}件の照合・退避と、変更分{len(package)}件の取得が完了。',flush=True)
    try:
        for name in package:
            write_one(root,name,package[name],0,1,backup/name)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    note = '（マイページはログイン転送を確認）' if 'Mypage.html' in ALLOWED else ''
    report(f'DEPLOY_OK  {REVISION[:7]}  {len(ORDER)}件のファイルと配信元・公開URLの確認が完了しました{note}。')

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
    initial=MANIFEST.copy()
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if previous_release(root):
            use_previous()
            report('登録導線版 de30f91 を確認。変更分のみ配置します。')
        if action == 'rollback':
            home=Path.home().resolve(strict=True)
            directory_ok(home)
            safe=home/'.imnormal-ui-backups'
            backup=safe/REVISION
            if os.path.lexists(safe):
                private_dir_check(safe)
                if os.path.lexists(backup) and previous_release(backup, True):
                    use_previous()
        states=inspect(root)
        report('Imnormal ' + REVISION[:7] + '  基準版',list(states.values()).count(0),'候補版',sum(states.values()),flush=True)
        if action=='check':
            require(len(set(states.values()))==1,'基準版と候補版が混在しています。')
            smoke(next(iter(states.values())),True)
            smoke(next(iter(states.values())),False)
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
        MANIFEST.update(initial)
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
