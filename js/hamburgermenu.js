document.addEventListener('DOMContentLoaded', function() {
    // ハンバーガーメニューを取得
    const menuIcon = document.querySelector('.hamburger-menu');
    const navLinks = document.querySelector('.main-menu');

    // ハンバーガーメニューが存在する場合のみ処理を行う
    if (menuIcon && navLinks) {
        function setOpen(open) {
            navLinks.classList.toggle('show', open);
            menuIcon.setAttribute('aria-expanded', String(open));
        }

        menuIcon.addEventListener('click', function() {
            setOpen(!navLinks.classList.contains('show'));
        });

        if (document.body.hasAttribute('data-imnormal-journal')) {
            setOpen(false);
            document.addEventListener('keydown', function(event) {
                if (event.key === 'Escape' && navLinks.classList.contains('show')) {
                    setOpen(false);
                    menuIcon.focus();
                }
            });
            document.addEventListener('click', function(event) {
                if (!menuIcon.contains(event.target) &&
                    (!navLinks.contains(event.target) || event.target.closest('a'))) {
                    setOpen(false);
                }
            });
        }
    } else {
        console.error('hamburger-menu または main-menu が見つかりません');
    }

    // サイドバーの右に > アイコンを追加する処理
    const linksWithIcons = document.querySelectorAll('.main-menu nav ul li a');
    linksWithIcons.forEach(link => {
        const span = document.createElement('span');
        span.classList.add('icon');
        span.textContent = '>';  // 右に > アイコンを追加
        link.appendChild(span);
    });
});