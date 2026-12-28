#!/usr/bin/env python3
"""Imnormal の公開記事2件の初期HTMLのタイトル・説明文・共有用メタ情報だけを更新する。Linux / Python 3.7 以上。
既定では確認だけ。--apply で対象を照合してから更新。--rollback で元の版へ戻す。
配信中プロセスと同じ一般ユーザー専用。確認済みのシステムサービスの再起動だけ sudo -n を使用する場合があります。
"""
import argparse
from html import escape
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

REVISION = '707e919f186c30e57e20c166500c082ece004d99'
PORT = None
HOST = 'www.imnormal.jp'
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
    verified_main = path.name == 'main.py' and mode in (0o755,0o775)
    require(verified_main or mode == 0o664 or (mode & 0o7133) == 0,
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
    if verified_main:
        require(sha(data) in MAIN_HASHES, 'main.py が基準版と一致しません。上書きしません。')
    return data

def file_hash(path):
    data = read_file(path)
    return '' if data is None else sha(data)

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

def make_backup(root,backup,items):
    require(items == {'main.py':MAIN_HASHES}, '退避対象が異なります。')
    for name in items:
        path = backup/name
        if path.parent != backup:
            private_dir(path.parent)
        if file_hash(path) == '':
            require(file_hash(root/name)==items[name][0], '退避前に対象が変わりました。')
            shutil.copy2(root/name,path,follow_symlinks=False)
            group = (root/name).lstat().st_gid
            if path.lstat().st_gid != group:
                os.chown(path, -1, group, follow_symlinks=False)
            with path.open('rb') as fd:
                os.fsync(fd.fileno())
        require(file_hash(path)==items[name][0] and permissions(root/name)==permissions(path),
                '退避の照合に失敗。 '+name)

    for folder in { (backup/p).parent for p in items }:
        sync_dir(folder)
    sync_dir(backup)
    sync_dir(backup.parent)
    sync_dir(backup.parent.parent)

def write_one(root,name,data,source,dest,meta):
    require(name == 'main.py', '更新対象が異なります。')
    hashes = MAIN_HASHES
    path = root/name
    directory_ok(path.parent)
    require(sha(data)==hashes[dest], '配置する内容の照合に失敗。 '+name)
    # 検証時に元の名前を使えるように、専用ディレクトリ内に同名で作成する。
    with tempfile.TemporaryDirectory(dir=str(path.parent),prefix='.article-update-') as stage:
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
        require(file_hash(temp)==hashes[dest] and file_hash(path)==hashes[source],
                '配置直前の照合に失敗。 '+name)
        os.replace(temp,path)
    sync_dir(path.parent)

def run(action):
    require(sys.platform.startswith('linux'), 'Imnormal の Linux サーバーで実行してください。')
    require(os.geteuid() != 0, 'root では実行できません。sudo を使わずに実行してください。')
    require(sys.version_info >= (3,7), 'この処理には Python 3.7 以上が必要です。')
    require(shutil.which('curl') is not None, '配信の確認に必要な curl がありません。')
    require(action in ('check','apply','rollback'), '操作が不正です。')
    require(type(PORT) is int and 1<=PORT<=65535, 'ポート番号を確認してください。')
    root=web_root()
    directory_ok(root)
    handle=os.open(root,os.O_DIRECTORY|os.O_RDONLY|os.O_NOFOLLOW)
    try:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        api_run(root, action)
        if action == 'apply':
            report('DEPLOY_OK  ' + REVISION[:7] + '  公開記事2件のタイトルと説明文を配信元と公開URLで確認しました。')
        elif action == 'rollback':
            report('ROLLBACK_OK  公開記事2件の基準版を確認しました。')
    finally:
        os.close(handle)


MAIN_HASHES = ('2f0f5b1dabd20ed29e4472c9ae0f12ba206b320c390f69f9b50153aeab461468',
               '1b79939e1348a2813fdd3c61df8556a447c770933b6acfd8f8f8fc734986ea32')
HELPER = 'scripts/career_detail_head.py'
HELPER_HASH = '22a2eb99284a8129d18bded7b4b487e534cf533464302a6556dcd118adabaee9'
TEMPLATE_HASH = '1638166d52981a23b3c25491495acf7b73b4c174044c3945ab87ac4f46fb20ec'
ARTICLES = (('/Career_detail.html?id=17&decision_id=3', '居心地の良い職場を離れ、', '日立製作所からコンサルへ。'),
            ('/Career_detail.html?id=25&decision_id=5', '自動車メーカーのエンジニアからコンサルへ', '自動車メーカーで開発を担当し、'))


def direct(suffix):
    p = subprocess.run(['curl','-q','--noproxy','*','-fs','--max-time','4',
                        '--max-filesize',str(LIMIT),'-H','Host: '+HOST,
                        '-H','X-Forwarded-Proto: https','-w','\n%{http_code}',
                        'http://127.0.0.1:'+str(PORT)+suffix],
                       capture_output=True, timeout=6)
    body, _, status = p.stdout.rpartition(b'\n')
    require(p.returncode == 0 and status == b'200' and len(body) <= LIMIT,
            'FastAPI から記事を取得できません。')
    return body


def matches(body, article, version, template):
    if version == 0:
        return body == template
    path, title, summary = article
    url = escape('https://' + HOST + path, quote=True)
    head, end, content = body.partition(b'</head>')
    expected = template.partition(b'</head>')[2]
    if not end or not expected or content != expected:
        return False
    head = head.decode('utf-8')
    def tag(key, value):
        prefix = r'<meta\s+id="career-detail-' + key + r'"[^<>]*?\bcontent="'
        return len(re.findall(prefix + re.escape(value), head)) == 1
    return ('<title id="career-detail-page-title">' + title in head
            and 'rel="canonical" href="' + url + '"' in head
            and tag('og-url', url + '"') and tag('og-title', title)
            and tag('og-description', summary) and tag('meta-description', summary))


def verify_articles(version, template, wait=False):
    until = time.monotonic() + (35 if wait else 0)
    while True:
        try:
            for article in ARTICLES:
                require(matches(direct(article[0]), article, version, template),
                        'FastAPI の記事表示が想定と異なります。' + article[0])
            break
        except (Stop, subprocess.TimeoutExpired):
            if time.monotonic() >= until:
                raise
            time.sleep(1)
    for local in (True, False):
        for article in ARTICLES:
            body, mime = request('https://' + HOST + article[0], local)
            require(mime == b'text/html' and matches(body, article, version, template),
                    ('配信元' if local else '公開URL')+'の記事が一致しません。'+article[0])


def listeners(root):
    require(web_root() == root, '配信元が変わりました。')
    ss = subprocess.run(['ss','-ltnp','sport = :'+str(PORT)], capture_output=True,
                        timeout=8, text=True, check=True)
    pids = {int(x) for x in re.findall(r'pid=(\d+)', ss.stdout)}
    require(pids, '待ち受けを確認できません。')
    for pid in pids:
        proc = Path('/proc', str(pid))
        require(proc.stat().st_uid == os.geteuid() and (proc/'cwd').resolve(strict=True) == root,
                '別の配信プロセスが含まれています。')
    return pids


def supervisor(root):
    # 秘密情報になりうる引数、環境変数は表示・保存しない。
    pids = listeners(root)
    kinds = set()
    managed = False
    reloadable = None
    for pid in sorted(pids):
        proc = Path('/proc',str(pid))
        argv = (proc/'cmdline').read_bytes().decode('utf-8','replace').strip('\0').split('\0')
        name = [os.path.basename(a) for a in argv[:4]]
        gunicorn = 'gunicorn' in name or argv[0].startswith('gunicorn: master [main:app]')
        uvicorn = 'uvicorn' in name
        if not (gunicorn or uvicorn):
            continue
        kinds.add('gunicorn' if gunicorn else 'uvicorn')
        if 'main:app' not in argv and not argv[0].startswith('gunicorn: master [main:app]'):
            continue
        if uvicorn and '--reload' in argv:
            return ('auto', pid)
        for cg in (proc/'cgroup').read_text().splitlines():
            path = cg.split(':',2)[-1]
            unit = path.split('/')[-1]
            if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.@-]*\.service',unit):
                continue
            if unit.startswith(('user@','session-','sshd','amazon-ssm','docker','containerd')):
                continue
            managed = True
            user = '/user.slice/' in path
            if not user and not path.startswith('/system.slice/'):
                continue
            args = ['systemctl'] + (['--user'] if user else [])
            p = subprocess.run(args+['show',unit,'-p','MainPID','-p','WorkingDirectory',
                                     '-p','ActiveState','-p','ControlGroup'],
                               capture_output=True, text=True, timeout=8)
            show = dict(s.split('=',1) for s in p.stdout.splitlines() if '=' in s)
            if (p.returncode == 0 and show.get('MainPID') == str(pid)
                    and show.get('ActiveState') == 'active' and show.get('ControlGroup') == path
                    and show.get('WorkingDirectory') in ('', '/', str(root))):
                return ('user' if user else 'system', unit)
        # Gunicorn の master へだけ HUP を送信できる。別の設定でのプリロードは要確認。
        if gunicorn and '--preload' not in argv:
            ppid = int(re.search(r'^PPid:\s*(\d+)',(proc/'status').read_text(),re.M)[1])
            if ppid not in pids and not argv[0].startswith('gunicorn: worker'):
                reloadable = ('hup', pid)
    if reloadable and not managed:
        return reloadable
    raise Stop('起動方法を特定できず、記事のファイルは変更していません。'
               ' 起動=' + ('/'.join(sorted(kinds)) or '未判定') +
               ' 待受数=' + str(len(pids)) + ' 管理元=' + ('systemd・照合不可' if managed else '未確認') + '。プロセスは停止していません。')


def reload_app(plan, root):
    mode, target = plan
    if mode == 'auto':
        return
    if mode == 'hup':
        require(supervisor(root) == plan, 'Gunicorn の管理元が切り替わりました。')
        os.kill(target, signal.SIGHUP)
        return
    require(mode in ('system','user') and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.@-]*\.service',target),
            '再起動方法を確認できません。')
    if mode == 'system':
        args = ['sudo','-n','systemctl']
    else:
        args = ['systemctl','--user']
    p = subprocess.run(args + ['restart',target], capture_output=True, timeout=65)
    require(p.returncode == 0, 'サービスの再起動ができません。'+target+' 終了コード '+str(p.returncode))


def put_helper(path, data):
    directory_ok(path.parent)
    require(sha(data) == HELPER_HASH, '追加モジュールの内容が異なります。')
    # 同じファイルシステム上で書き込みを完了した後、既存パスを置き換えずに公開する。
    fd, temp = tempfile.mkstemp(dir=str(path.parent), prefix='.detail-')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush()
            os.fchmod(f.fileno(), 0o644)
            os.fsync(f.fileno())
        os.link(temp, path, follow_symlinks=False)
    finally:
        os.unlink(temp)
    sync_dir(path.parent)
    require(file_hash(path) == HELPER_HASH, '追加モジュールの照合に失敗しました。')


def api_run(root, action):
    directory_ok(root)
    directory_ok(root/'scripts')
    main, helper = root/'main.py', root/HELPER
    view = root/'Career_detail.html'
    require(not view.is_symlink() and view.is_file() and view.stat().st_size <= LIMIT,
            'Career_detail.html を確認できません。')
    template = view.read_bytes()
    require(sha(template) == TEMPLATE_HASH, '記事のHTMLテンプレートが基準版と違います。')
    mh, hh = file_hash(main), file_hash(helper)
    require(mh in MAIN_HASHES, 'main.py が基準版と異なります。上書きしません。SHA-256 ' + mh[:12])
    source = MAIN_HASHES.index(mh)
    require(hh == (HELPER_HASH if source else ''), '記事モジュールの状態が想定外です。上書きしません。')
    verify_articles(source, template)
    dest = int(action == 'apply')
    if action == 'check' or dest == source:
        report('API_CHECK_OK  記事2件を確認。変更なし。', flush=True)
        return
    home = Path.home().resolve(strict=True)
    directory_ok(home)
    safe = home/'.imnormal-api-backups'
    require(root != home and root not in home.parents and safe not in root.parents and safe != root,
            '退避先が配信元と重なっています。')
    backup = safe/REVISION
    plan = supervisor(root)
    report('記事を確認。再読込方法', plan[0], plan[1] if plan[0] in ('system','user') else '',flush=True)
    old = read_file(main)
    if dest:
        data = request(RAW+'main.py')[0]
        module = request(RAW+HELPER)[0]
        require(sha(data) == MAIN_HASHES[1] and sha(module) == HELPER_HASH,
                '記事の候補版がGitHubの内容と一致しません。')
        private_dir(safe)
        private_dir(backup)
        make_backup(root, backup, {'main.py': MAIN_HASHES})
    else:
        private_dir_check(safe)
        private_dir_check(backup)
        data = read_file(backup/'main.py')
        module = read_file(helper)
    require(sha(old) == mh and sha(data) == MAIN_HASHES[dest] and sha(module) == HELPER_HASH,
            '記事の保存内容を確認できません。')
    compile(data, 'main.py', 'exec')
    compile(module, HELPER, 'exec')
    require(supervisor(root) == plan and file_hash(main) == mh and file_hash(helper) == hh,
            '起動方法または記事ファイルが変わりました。')
    try:
        if dest:
            put_helper(helper, module)
        if plan[0] in ('system','user'):
            require(supervisor(root) == plan, '管理サービスが切り替わりました。')
        write_one(root,'main.py',data,source,dest,backup/'main.py')
        reload_app(plan,root)
        verify_articles(dest, template, wait=True)
        require(web_root() == root and file_hash(main) == MAIN_HASHES[dest] and file_hash(helper) == HELPER_HASH,
                '記事の配備後の照合に失敗しました。')
        if not dest:
            helper.unlink()
            sync_dir(helper.parent)
            if plan[0] == 'auto':
                time.sleep(2)
                verify_articles(0,template,wait=True)
    except BaseException:
        previous = {s: signal.signal(s,signal.SIG_IGN) for s in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT)}
        try:
            if source and not file_hash(helper):
                put_helper(helper,module)
            if file_hash(main) == MAIN_HASHES[dest]:
                write_one(root,'main.py',old,dest,source,backup/'main.py')
                try:
                    reload_app(plan,root)
                except Exception:
                    report('復元時の再起動は未確認。元の配信を検査します。')
            if not source and file_hash(helper) == HELPER_HASH and file_hash(main) == mh:
                helper.unlink()
                sync_dir(helper.parent)
            require(file_hash(main) == mh and file_hash(helper) == hh, '記事の復元結果を確認できません。')
            if plan[0] == 'auto':
                time.sleep(2)
            verify_articles(source,template,wait=True)
            report('API_RESTORED  記事の変更前の状態を確認しました。')
        except BaseException:
            raise Stop('記事の復旧を確認できません。再実行せず退避と起動状態をご確認ください。')
        finally:
            for s, handler in previous.items():
                signal.signal(s,handler)
        raise
    report('API_OK  記事2件の変更を確認しました。')


def interrupted(signum, frame):
    raise Stop('処理を中断しました。')

if __name__=='__main__':
    report('実行環境', sys.platform, 'Python', sys.version.split()[0], flush=True)
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    parser.add_argument('--port', type=int, required=True, help='このホストで FastAPI が待ち受けているポート')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='記事2件の初期HTMLのメタ情報を更新')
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
