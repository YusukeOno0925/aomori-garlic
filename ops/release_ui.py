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

REVISION = 'e5ec9c4f110525839b68d872c5800d2dfa64457c'
MANIFEST = {
    "Career_detail.html": [
        "fcfd6f074058fe7827181f6a0d30f87ba85837e9afd50812abc0a1d138717c2b",
        "26c63b2b395c261e165f5eb14e2af9e0caef9c537bb2413c973d7069e59bdb7a"
    ],
    "Career_overview.html": [
        "cb74df3a1d16b9f5128aee173e1ffd490863eb12c1ea98383f99bbb3d08aeb50",
        "e6082400875788a3a476ecc629a7c6929bf7c4d2979265561cb61799480d2e83"
    ],
    "Home.html": [
        "489e720161ca3837bb1ea66e0d0f0ccc210bfba54d67568f0cace388e81ef712",
        "835285a45aaf2cb3be09f10702e116f85185533337bc4bbb3aa9b5148a86d8ee"
    ],
    "Login.html": [
        "bf3dde2c2145d7113f3c128d6e38e4eec9a7e3edb215e6859fc3adfb3f2d1146",
        "d1a6e05434a3d236b4bfed4b5d2b3606f5da280246a037d9f8995a76fbf83e20"
    ],
    "Register.html": [
        "5551a48747f712b1dcd35272b1c004bdaedd83cb8e686bb9ffafaf2deefa006a",
        "6d6fc8f32eef50228246236ae33854e4159c606b9da12a72e445ac27ebb8e71a"
    ],
    "css/imnormal-journal.css": [
        "",
        "40e85780255bf4441a573741ea3b8155c51d3c9940cc9d44130a29c7138bd0d4"
    ],
    "images/choice-contours.svg": [
        "",
        "8966acfa7c159e5c6dd24bf4b3286a761fe9b6113214f38e8bf0f124141f15d8"
    ],
    "js/career_detail.js": [
        "72e70b62ec07704cfbaa70b4f7a10373bf6510cc913e2b07ba801c3602272561",
        "24c8f5f593cf46173b8ad2eff9b27b4e95277889d66141066b5ac9d740bb2ffb"
    ],
    "js/career_journey.js": [
        "",
        "90bbe480fe61647cc7a3b196e4d384741de293b0e5536f40efced2fd0ad00477"
    ],
    "js/career_overview.js": [
        "9e0e00a1aa40b08e914dde77881e58a0c14818e9ae57ad1e4970535413915fa8",
        "8e7a39d17873c091781e3d6d9c82bd0adf54002e12ec443031b091fc893afa28"
    ],
    "js/career_return.js": [
        "44ca71dd5ff2890011d4195c23a78898b4d605399dffc4a63305dca1dfdac8a5",
        "a7f7258568db3fecdd893544bd195ade8ced611592551838d3d509d1bbc435c6"
    ],
    "js/hamburgermenu.js": [
        "919dba5ba0859f509daef846d3e3ba440378793da520f0d584232ffc8827b9a0",
        "267d25f244b3fe4ffc564c3221e466c9bca63eb6d0391c1df649a1184399b2c7"
    ],
    "js/register.js": [
        "270784c9925e1a9fbbae4038bd7794949a608c7a547705e1ff22dc04b7ec38f2",
        "c96af865db2f9d39949b10d1a3125f686b7d47d05768d17e85a9d2ff843988c4"
    ],
    "js/similar-stories.js": [
        "422f72eb7483576082c356c86bb926a59da1b521d1442ef5cad59343c4dcf88d",
        "93244f01077375877ac8697f10c563d07acc507fa8edf1776792fc7faf74d811"
    ]
}

NEW = {"css/imnormal-journal.css", "images/choice-contours.svg", "js/career_journey.js"}
ALLOWED = NEW | {
    "Home.html", "Career_overview.html", "Career_detail.html", "Register.html", "Login.html",
    "js/career_detail.js", "js/career_overview.js", "js/career_return.js",
    "js/hamburgermenu.js", "js/register.js", "js/similar-stories.js",
}


def valid_manifest():
    if not isinstance(MANIFEST, dict) or set(MANIFEST) != ALLOWED:
        return False
    if not re.fullmatch("[0-9a-f]{7,40}", REVISION):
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
ORDER = sorted(ALLOWED, key=lambda s: (s.endswith('.html'), s not in NEW, s == 'Home.html', s))
RAW = 'https://raw.githubusercontent.com/YusukeOno0925/aomori-garlic/' + REVISION + '/'
LIMIT = 1024 * 1024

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
    folder = path.name if path.name in ('css', 'js', 'images') else '作業ディレクトリ'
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

def read_file(path):
    try:
        st = path.lstat()
    except FileNotFoundError:
        return None
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_size <= LIMIT and
            st.st_uid == os.geteuid() and not st.st_mode & 0o7133,
            '所有者・権限・リンクを確認してください。 ' + path.name + ' モード ' + format(stat.S_IMODE(st.st_mode),'04o'))
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        require(os.path.samestat(st,os.fstat(fd)), '照合中にファイルが変わりました。')
        data = f.read(LIMIT+1)
    require(len(data) == st.st_size and path.lstat().st_ctime_ns == st.st_ctime_ns,
            'ファイルの照合をやり直してください。')
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

def inspect(root):
    states = {}
    for parent in [root,root/'css',root/'js',root/'images']:
        directory_ok(parent)
    unexpected = []
    for name in ORDER:
        actual = file_hash(root/name)
        if actual not in MANIFEST[name]:
            unexpected.append(name)
        else:
            states[name] = MANIFEST[name].index(actual)
    require(not unexpected, '基準版と異なるファイルあり。上書きしません。 ' + ', '.join(unexpected))
    return states

def request(url, local=False):
    cmd = ['curl','-q','--proto','=https','--noproxy','*','--silent',
           '--max-time','15','--connect-timeout','6','--max-filesize',str(LIMIT),
           '--header','Cache-Control: no-cache','-w','\n%{http_code} %{content_type}']
    if local:
        cmd.extend(['--resolve', HOST+':443:127.0.0.1'])
    # GitHub の固定ファイルの取得中だけ、一時障害を再試行。前の応答は混ぜない。
    delays = (0, 1, 2, 4) if not local and url.startswith(RAW) else (0,)
    for delay in delays:
        if delay:
            time.sleep(delay)
        p = subprocess.run(cmd+[url],capture_output=True,timeout=18)
        content,sep,result = p.stdout.rpartition(b'\n')
        code = result[:3] if sep and result[:3].isdigit() else b'000'
        if p.returncode == 0 and code == b'200':
            break
        if p.returncode not in (6,7,18,28,52,55,56) and not (
            p.returncode == 0 and code in (b'408',b'429',b'500',b'502',b'503',b'504')
        ):
            break
    require(p.returncode == 0 and sep and len(content)<=LIMIT and result.startswith(b'200 '),
            'HTTPSで取得できません。 ' + url.split('/')[2] + ' / ' + url.rsplit('/',1)[-1]
            + ' HTTP ' + code.decode('ascii') + ' curl ' + str(p.returncode))
    return content, result[4:].split(b';')[0].lower()

def candidate(name):
    content, _ = request(RAW+name)
    require(sha(content)==MANIFEST[name][1], 'GitHub の内容が候補版と異なります。 '+name)
    return content

def smoke(version, local):
    # ローカル Nginx もホスト名と TLS 証明書を検証する。ログインや申込は行わない。
    types = {'.html':(b'text/html',),'.css':(b'text/css',),'.js':(b'text/javascript',b'application/javascript',b'application/x-javascript'),'.svg':(b'image/svg+xml',)}
    for name in ORDER:
        if not MANIFEST[name][version]:
            continue
        content, mime = request('https://'+HOST+'/'+name, local)
        require(mime in types[Path(name).suffix] and sha(content)==MANIFEST[name][version],
                ('配信元' if local else '公開URL')+'の内容または種類が一致しません。 '+name)

def private_dir(path):
    path.mkdir(mode=0o700,exist_ok=True)
    directory_ok(path)
    require(not path.lstat().st_mode & 0o077, '退避先の公開範囲を確認してください。')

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
        orig, saved = (root/name).lstat(), path.lstat()
        require(file_hash(path)==MANIFEST[name][0] and orig.st_gid==saved.st_gid and orig.st_mode==saved.st_mode,
                '退避の照合に失敗。 '+name)

    for folder in { (backup/p).parent for p in ORDER if p not in NEW }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def restore_sources(backup):
    for name in ORDER:
        if name not in NEW:
            if (backup/name).parent != backup:
                directory_ok((backup/name).parent)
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
    # 同じディレクトリで作成してから置き換える。元の所有者・権限を維持。
    fd,temp = tempfile.mkstemp(dir=str(path.parent), prefix='.ui-update-')
    temp=Path(temp)
    try:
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
        require(file_hash(temp)==MANIFEST[name][dest] and file_hash(path)==MANIFEST[name][source],
                '配置直前の照合に失敗。 '+name)
        if MANIFEST[name][source]:
            os.replace(temp,path)
        else:
            os.link(temp,path)
    finally:
        try:
            temp.unlink()
        except FileNotFoundError:
            pass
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
        report('RESTORED  元の11ファイルと新規3件の未配置を確認しました。',flush=True)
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
    report('画面14件の取得、照合、更新前の退避が完了。',flush=True)
    try:
        for name in ORDER:
            write_one(root,name,package[name],0,1,None if name in NEW else root/name)
        require(web_root()==root and set(inspect(root).values())=={1},'更新後のファイル照合に失敗。')
        smoke(1,True)
        smoke(1,False)
    except BaseException:
        recover(root,backup)
        raise
    report('DEPLOY_OK  e5ec9c4  14件のファイル、配信元、公開URLの照合が完了しました。')

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(len(ORDER)==14 and len(NEW)==3 and valid_manifest(),'照合表が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        states=inspect(root)
        report('Imnormal e5ec9c4  基準版',list(states.values()).count(0),'候補版',sum(states.values()),flush=True)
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
            directory_ok(safe)
            directory_ok(backup)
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
