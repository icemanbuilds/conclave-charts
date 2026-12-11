(function(){
  var box = document.createElement('pre'); box.id='err'; box.style.display='none';
  document.addEventListener('DOMContentLoaded', function(){ document.body.appendChild(box); });
  window.addEventListener('error', function(e){
    box.textContent += 'ERR: ' + e.message + ' @ ' + (e.filename||'').split('/').pop() + ':' + e.lineno + '\n';
  });
})();
/* Page behaviour: lazy chart mount and the two levels of reveal. */
(function () {
    var cards = window.CONCLAVE.cards;

    function toggle(btn, panel, on) {
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (panel) panel.hidden = !on;
    }

    document.querySelectorAll('[data-reveal]').forEach(function (btn) {
        var id = btn.getAttribute('data-reveal');
        var panel = document.getElementById('result-' + id);
        btn.addEventListener('click', function () {
            var on = btn.getAttribute('aria-expanded') !== 'true';
            toggle(btn, panel, on);
            btn.querySelector('.rl').textContent = on ? 'Hide the result' : 'What happened';
            window.ConclaveCharts.setRevealed(Number(id), on);
        });
    });

    document.querySelectorAll('[data-deep]').forEach(function (btn) {
        var id = btn.getAttribute('data-deep');
        var panel = document.getElementById('deep-' + id);
        btn.addEventListener('click', function () {
            var on = btn.getAttribute('aria-expanded') !== 'true';
            toggle(btn, panel, on);
            btn.querySelector('.rl').textContent = on ? 'Hide the reasoning' : 'Full reasoning';
        });
    });

    document.querySelectorAll('[data-day]').forEach(function (btn) {
        var id = btn.getAttribute('data-day');
        var panel = document.getElementById('closed-' + id);
        btn.addEventListener('click', function () {
            var on = btn.getAttribute('aria-expanded') !== 'true';
            toggle(btn, panel, on);
            btn.querySelector('.rl').textContent = on ? 'Hide the close' : 'What closed on the day';
        });
    });

    /* every chart mounts on load: seventeen static charts, no lazy loading needed */
    function mountAll() {
        window.ConclaveCharts.mountAll();
        /* ?open=1133 opens a card's result, so a single card can be linked or checked */
        var m = /[?&]open=([0-9,]+)/.exec(window.location.search);
        if (m) m[1].split(',').forEach(function (id) {
            var b = document.querySelector('[data-reveal="' + id + '"]');
            if (b && b.getAttribute('aria-expanded') !== 'true') b.click();
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
    else mountAll();

    /* a revealed card that is already on screen re-renders with its exit chart mounted */
    window.addEventListener('resize', function () { /* charts handle their own resize */ });
})();
