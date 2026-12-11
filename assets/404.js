// 404：「返回上一站」
(function () {
  const b = document.getElementById('back');
  if (!b) return;
  b.addEventListener('click', () => {
    if (history.length > 1 && document.referrer) history.back();
    else location.href = '/';
  });
})();
