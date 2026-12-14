// Без JavaScript сайт працює: обидва прайси видно повністю, кнопки запису
// та дзвінка ведуть напряму, фото відкриваються як звичайні посилання.
// Кожен блок незалежний: помилка в одному не ламає інші.
(function () {
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var root = document.documentElement;

  function all(selector, from) {
    return Array.prototype.slice.call((from || document).querySelectorAll(selector));
  }

  function safe(fn) {
    try { fn(); } catch (error) { if (window.console) console.error(error); }
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // одне оновлення на кадр
  function onFrame(fn) {
    var waiting = false;
    return function () {
      if (waiting) return;
      waiting = true;
      window.requestAnimationFrame(function () { waiting = false; fn(); });
    };
  }

  // ---------- шторку можна пропустити дотиком ----------
  safe(function () {
    var curtain = document.querySelector('.curtain');
    if (curtain) curtain.addEventListener('click', function () { root.classList.remove('curtain-on'); });
  });

  // ---------- барбер -> послуги -> чек ----------
  // Назви, тривалість і ціни читаються з прайсу на сторінці.
  safe(function () {
    var who = document.getElementById('who');
    var check = document.getElementById('check');
    if (!who || !check) return;

    // одна стрижка за візит; комбо теж стрижка
    var CUTS = ['cut', 'long', 'one', 'combo', 'kid', 'father'];
    var barber = null;
    var picked = {};
    var opened = false;
    var refresh = null;

    var lists = all('[data-list]').map(function (board) {
      var list = {
        id: board.getAttribute('data-list'),
        name: board.getAttribute('data-name'),
        level: board.getAttribute('data-level'),
        board: board,
        items: {},
        order: []
      };
      all('li[data-key]', board).forEach(function (row) {
        var key = row.getAttribute('data-key');
        var item = {
          key: key,
          name: row.querySelector('.menu__name').textContent,
          price: parseInt(row.querySelector('b').textContent, 10),
          time: parseInt(row.getAttribute('data-min'), 10),
          row: row
        };
        list.items[key] = item;
        list.order.push(key);
      });
      return list;
    });

    var cards = all('.who__card', who);
    var notice = who.querySelector('.who__notice');
    var lines = check.querySelector('.receipt__lines');
    var copy = check.querySelector('[data-copy]');
    var status = check.querySelector('.receipt__status');
    var manual = check.querySelector('.receipt__manual');
    var combo = check.querySelector('.receipt__combo');
    var cart = document.querySelector('.cart');
    var live = document.getElementById('order-live');
    var sheet = document.getElementById('check-sheet');
    var home = check.parentNode;
    var hasDialog = typeof HTMLDialogElement === 'function';

    function listById(id) {
      return lists.filter(function (list) { return list.id === id; })[0];
    }

    function selected() {
      if (!barber) return [];
      return barber.order.filter(function (key) { return picked[key]; })
        .map(function (key) { return barber.items[key]; });
    }

    function sum(items, field) {
      return items.reduce(function (total, item) { return total + item[field]; }, 0);
    }

    function duration(minutes) {
      var h = Math.floor(minutes / 60);
      var m = minutes % 60;
      return [h ? h + ' год' : '', m ? m + ' хв' : ''].join(' ').trim();
    }

    function positions(count) {
      var last = count % 10;
      var teen = count % 100 > 10 && count % 100 < 15;
      return count + (last === 1 && !teen ? ' позиція' : last > 1 && last < 5 && !teen ? ' позиції' : ' позицій');
    }

    function choose(list) {
      if (barber === list) return;
      var lost = [];
      if (barber) {
        Object.keys(picked).forEach(function (key) {
          if (list.items[key]) return;
          lost.push(barber.items[key].name);
          delete picked[key];
        });
      }
      barber = list;
      notice.textContent = lost.length ? 'У прайсі «' + list.level + '» немає: ' + lost.join(', ') + '. Прибрано з чека.' : '';
      list.board.classList.remove('in-swap');
      void list.board.offsetWidth;
      list.board.classList.add('in-swap');
    }

    function toggle(list, key) {
      choose(list);
      notice.textContent = '';
      if (picked[key]) {
        delete picked[key];
      } else if (key === 'beard' && picked.combo) {
        notice.textContent = 'Борода вже входить у комбо.';
      } else {
        var removed = [];
        if (CUTS.indexOf(key) > -1) {
          CUTS.forEach(function (other) {
            if (!picked[other]) return;
            removed.push(list.items[other].name);
            delete picked[other];
          });
        }
        if (key === 'combo' && picked.beard) {
          removed.push(list.items.beard.name);
          delete picked.beard;
        }
        picked[key] = true;
        if (removed.length) notice.textContent = 'Замінено: ' + removed.join(', ') + ' → ' + list.items[key].name + '.';
      }
      render();
    }

    // цифри, що прокручуються, як на касі
    function roll(box, text) {
      while (box.children.length > text.length) box.removeChild(box.firstChild);
      while (box.children.length < text.length) box.insertBefore(make('span'), box.firstChild);
      var turns = [];
      text.split('').forEach(function (char, i) {
        var slot = box.children[i];
        if (/\d/.test(char)) {
          if (slot.className !== 'reel') {
            slot.className = 'reel';
            slot.textContent = '';
            var strip = make('span');
            for (var d = 0; d < 10; d++) strip.appendChild(make('span', '', String(d)));
            slot.appendChild(strip);
          }
          turns.push([slot.firstChild, Number(char)]);
        } else {
          slot.className = 'sign';
          slot.textContent = char;
        }
      });
      void box.offsetWidth;
      turns.forEach(function (turn) { turn[0].style.transform = 'translateY(' + (-turn[1] * 10) + '%)'; });
    }

    function line(item) {
      var row = make('li');
      row.setAttribute('data-id', barber.id + '-' + item.key);
      var button = make('button', 'receipt__x', '×');
      button.type = 'button';
      button.setAttribute('aria-label', 'Прибрати: ' + item.name);
      button.addEventListener('click', function () {
        delete picked[item.key];
        notice.textContent = '';
        render();
        status.textContent = 'Прибрано: ' + item.name;
        (lines.querySelector('.receipt__x') || check).focus();
      });
      row.appendChild(make('span', '', item.name));
      row.appendChild(make('b', '', item.price + ' грн'));
      row.appendChild(button);
      return row;
    }

    function message() {
      var items = selected();
      var text = ['VORNAR Barbershop', 'Барбер: ' + barber.name + ' (' + barber.level + ')'];
      items.forEach(function (item) { text.push('• ' + item.name + ' — ' + item.price + ' грн'); });
      text.push('Разом: ' + sum(items, 'price') + ' грн, орієнтовно ' + duration(sum(items, 'time')));
      return text.join('\n');
    }

    function render() {
      var items = selected();
      var total = sum(items, 'price') + ' грн';

      who.classList.toggle('chosen', !!barber);
      cards.forEach(function (card) {
        card.setAttribute('aria-pressed', String(!!barber && card.getAttribute('data-barber') === barber.id));
      });
      lists.forEach(function (list) {
        list.board.hidden = !!barber && list !== barber;
        list.order.forEach(function (key) {
          list.items[key].button.setAttribute('aria-pressed', String(list === barber && !!picked[key]));
        });
      });

      // рядки чека: лишаємо наявні, нові "друкуються"
      var wanted = items.map(function (item) { return barber.id + '-' + item.key; });
      all('li', lines).forEach(function (row) {
        if (wanted.indexOf(row.getAttribute('data-id')) === -1) lines.removeChild(row);
      });
      items.forEach(function (item, i) {
        var id = wanted[i];
        var row = lines.children[i];
        if (row && row.getAttribute('data-id') === id) return;
        lines.insertBefore(line(item), row || null);
      });

      check.querySelector('[data-barber-line]').textContent =
        barber ? 'Барбер: ' + barber.name + ' · ' + barber.level : 'Барбера ще не обрано';
      var empty = check.querySelector('.receipt__empty');
      empty.hidden = items.length > 0;
      empty.textContent = barber ? 'Тепер оберіть послуги.' : 'Спершу оберіть барбера.';
      roll(check.querySelector('[data-sum]'), total);
      check.querySelector('[data-sum-text]').textContent = total;

      var time = check.querySelector('.receipt__time');
      time.hidden = !items.length;
      time.querySelector('b').textContent = duration(sum(items, 'time'));

      // підказка: стрижка і борода окремо дорожчі за комбо
      var saving = barber && picked.cut && picked.beard &&
        barber.items.cut.price + barber.items.beard.price > barber.items.combo.price;
      combo.hidden = !saving;
      if (saving) {
        combo.querySelector('p').textContent = barber.items.combo.name + ' — ' + barber.items.combo.price +
          ' грн, а окремо за прайсом ' + (barber.items.cut.price + barber.items.beard.price) + ' грн.';
      }

      copy.disabled = !items.length;
      status.textContent = '';
      manual.hidden = true;

      cart.hidden = !items.length;
      cart.parentNode.classList.toggle('has-cart', items.length > 0);
      roll(cart.querySelector('[data-sum]'), total);
      cart.querySelector('[data-sum-text]').textContent = 'Разом ' + total;
      cart.querySelector('[data-count]').textContent = positions(items.length);
      live.textContent = items.length ? 'Разом ' + total + ', ' + positions(items.length) : '';
      if (refresh) refresh();
    }

    // рядки прайсу стають кнопками
    lists.forEach(function (list) {
      list.order.forEach(function (key) {
        var item = list.items[key];
        var button = make('button', 'menu__btn');
        button.type = 'button';
        var mark = make('span', 'menu__mark');
        mark.setAttribute('aria-hidden', 'true');
        button.appendChild(mark);
        while (item.row.firstChild) button.appendChild(item.row.firstChild);
        item.row.appendChild(button);
        item.row.classList.add('has-btn');
        item.button = button;
        button.addEventListener('click', function () { toggle(list, key); });
      });
    });

    cards.forEach(function (card) {
      card.addEventListener('click', function () {
        choose(listById(card.getAttribute('data-barber')));
        render();
      });
    });

    combo.querySelector('button').addEventListener('click', function () {
      toggle(barber, 'combo');
      check.focus();
    });

    function copied() { status.textContent = 'Скопійовано.'; }

    function fallback(text) {
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
      if (ok) {
        manual.hidden = true;
        copy.focus();
        copied();
      } else {
        status.textContent = 'Виділіть текст нижче та скопіюйте вручну.';
      }
    }

    copy.addEventListener('click', function () {
      var text = message();
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback(text);
      navigator.clipboard.writeText(text).then(copied, function () { fallback(text); });
    });

    // на телефоні чек відкривається знизу
    cart.addEventListener('click', function () {
      if (!hasDialog || opened) { check.scrollIntoView({ block: 'start' }); return; }
      sheet.querySelector('.sheet__body').appendChild(check);
      sheet.showModal();
    });

    if (hasDialog) {
      sheet.addEventListener('click', function (event) {
        if (event.target === sheet) sheet.close();
      });
      sheet.addEventListener('close', function () { home.appendChild(check); });
      var wide = window.matchMedia('(min-width: 900px)');
      var leave = function () { if (wide.matches && sheet.open) sheet.close(); };
      if (wide.addEventListener) wide.addEventListener('change', leave);
      else wide.addListener(leave);
    } else {
      root.classList.add('no-dialog');
      cart.removeAttribute('aria-haspopup');
    }

    // ---------- крок "Коли вам зручно" ----------
    // Нічого не надсилається саме: складаємо лише текст заявки.
    var step = document.getElementById('koly');
    var form = document.getElementById('book-form');
    var next = document.getElementById('book-next');
    var send = document.getElementById('book-send');
    var output = document.getElementById('book-text');
    var sendStatus = document.getElementById('book-status');
    var stamp = check.querySelector('.receipt__stamp');
    var when = check.querySelector('.receipt__when');
    var name = form.elements.client;
    var phone = form.elements.phone;
    var WEEK = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    var MONTHS = ['січ', 'лют', 'бер', 'квіт', 'трав', 'черв', 'лип', 'серп', 'вер', 'жовт', 'лист', 'груд'];

    check.tabIndex = -1;

    function scrollTo(element) {
      element.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    }

    // дата й час за Києвом
    function now() {
      var parts = {};
      new Intl.DateTimeFormat('en-GB', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
        hour12: false, timeZone: 'Europe/Kiev'
      }).formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
      return {
        date: parts.year + '-' + parts.month + '-' + parts.day,
        minutes: (Number(parts.hour) % 24) * 60 + Number(parts.minute)
      };
    }

    function tile(group, value, parts) {
      var label = make('label', 'tile-pick');
      var input = make('input');
      input.type = 'radio';
      input.name = group;
      input.value = value;
      var face = make('span');
      parts.forEach(function (part) { face.appendChild(make(part[0], '', part[1])); });
      label.appendChild(input);
      label.appendChild(face);
      return label;
    }

    function value(group) {
      var input = form.querySelector('input[name="' + group + '"]:checked');
      return input ? input.value : '';
    }

    // 14 днів, починаючи з сьогодні
    function days() {
      var box = document.getElementById('book-days');
      var start = now().date;
      if (box.getAttribute('data-start') === start) return;
      var keep = value('day');
      var p = start.split('-').map(Number);
      box.setAttribute('data-start', start);
      box.textContent = '';
      for (var i = 0; i < 14; i++) {
        var date = new Date(Date.UTC(p[0], p[1] - 1, p[2] + i));
        var iso = date.toISOString().slice(0, 10);
        var label = tile('day', iso, [
          ['small', i ? WEEK[date.getUTCDay()] : 'сьогодні'],
          ['b', String(date.getUTCDate())],
          ['small', MONTHS[date.getUTCMonth()]]
        ]);
        label.firstChild.checked = iso === keep;
        box.appendChild(label);
      }
    }

    function hours() {
      var box = document.getElementById('book-times');
      for (var at = 600; at <= 1230; at += 30) {
        var text = Math.floor(at / 60) + ':' + (at % 60 ? '30' : '00');
        var label = tile('time', text, [['b', text]]);
        label.firstChild.setAttribute('data-at', at);
        box.appendChild(label);
      }
    }

    // минулий сьогоднішній час недоступний
    function past() {
      days();
      var today = now();
      var closed = today.minutes >= 1230;
      var first = form.querySelector('input[name="day"]');
      first.disabled = closed;
      if (closed) first.checked = false;
      var isToday = value('day') === today.date;
      all('input[name="time"]', form).forEach(function (input) {
        input.disabled = isToday && Number(input.getAttribute('data-at')) <= today.minutes;
        if (input.disabled) input.checked = false;
      });
      document.getElementById('book-late').hidden = !closed;
    }

    function dayText() {
      var iso = value('day');
      return iso ? iso.split('-').reverse().join('.') : '';
    }

    function error(id, text) {
      var box = document.getElementById(id);
      box.textContent = text;
      box.hidden = !text;
    }

    function print(field, text) {
      var cell = when.querySelector('[data-' + field + ']');
      var shown = text || '—';
      if (cell.textContent === shown) return;
      cell.textContent = shown;
      cell.classList.remove('inked');
      void cell.offsetWidth;
      cell.classList.add('inked');
    }

    // будь-яка зміна знімає штамп, щоб не надіслати старий текст
    function unstamp() {
      stamp.hidden = true;
      send.hidden = true;
      sendStatus.textContent = '';
      output.hidden = true;
    }

    function update() {
      var ready = !!barber && selected().length > 0;
      next.setAttribute('aria-disabled', String(!ready));
      document.getElementById('book-hint').textContent = ready
        ? 'Далі — день, час і ваші контакти.'
        : barber ? 'Оберіть хоча б одну послугу.' : 'Спершу оберіть барбера та послугу.';
      if (ready) error('err-services', '');
      print('day', dayText());
      print('time', value('time'));
      print('client', name.value.trim());
      unstamp();
    }

    function open() {
      if (!opened) {
        opened = true;
        if (hasDialog && sheet.open) sheet.close();
        step.hidden = false;
        home = document.getElementById('book-check');
        home.appendChild(check);
        document.querySelector('.order').classList.add('solo');
        when.hidden = false;
        var after = document.getElementById('roboty');
        after.classList.remove('cut--from-cream');
        after.classList.add('cut--from-black');
        next.setAttribute('aria-expanded', 'true');
      }
      past();
      update();
    }

    next.addEventListener('click', function () {
      if (next.getAttribute('aria-disabled') === 'true') {
        scrollTo(who);
        cards[0].focus({ preventScroll: true });
        return;
      }
      open();
      scrollTo(step);
      document.getElementById('book-title').focus({ preventScroll: true });
    });

    form.addEventListener('change', function (event) {
      if (event.target.name === 'day') past();
      if (event.target.name === 'day' || event.target.name === 'time') error('err-' + event.target.name, '');
      update();
    });
    form.addEventListener('input', function (event) {
      if (event.target !== name && event.target !== phone) return;
      event.target.removeAttribute('aria-invalid');
      error('err-' + event.target.name, '');
      update();
    });

    function request() {
      var items = selected();
      var text = [
        'Заявка на запис у VORNAR Barbershop',
        'Ім’я: ' + name.value.trim(),
        'Телефон: ' + phone.value.trim(),
        'Барбер: ' + barber.name + ' (' + barber.level + ')',
        'Послуги:'
      ];
      items.forEach(function (item) { text.push('• ' + item.name + ' — ' + item.price + ' грн'); });
      text.push('Разом орієнтовно: ' + sum(items, 'price') + ' грн, ' + duration(sum(items, 'time')));
      text.push('Коли: ' + dayText() + ' о ' + value('time'));
      return text.join('\n');
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      past();
      var digits = phone.value.replace(/[\s()\-.]/g, '');
      var checks = [
        ['err-services', barber && selected().length ? '' : 'Оберіть барбера й хоча б одну послугу вище.', who.querySelector('.who__card')],
        ['err-day', value('day') ? '' : 'Оберіть день.', form.querySelector('input[name="day"]:not(:disabled)')],
        ['err-time', value('time') ? '' : 'Оберіть час.', form.querySelector('input[name="time"]:not(:disabled)')],
        ['err-client', name.value.trim().length > 1 ? '' : 'Вкажіть, будь ласка, ваше ім’я.', name],
        ['err-phone', /^(0\d{9}|380\d{9}|\+\d{10,14})$/.test(digits) ? '' : 'Вкажіть номер повністю, наприклад 0XX XXX XX XX.', phone]
      ];
      var first = null;
      checks.forEach(function (item) {
        error(item[0], item[1]);
        if (item[2] === name || item[2] === phone) item[2].setAttribute('aria-invalid', String(!!item[1]));
        if (item[1] && !first) first = item[2];
      });
      if (first) { first.focus(); return; }

      output.value = request();
      output.rows = output.value.split('\n').length + 2;
      document.getElementById('book-sms').href = 'sms:+380977001050?&body=' + encodeURIComponent(output.value);
      stamp.hidden = false;
      send.hidden = false;
      scrollTo(check);
      document.getElementById('book-send-title').focus({ preventScroll: true });
    });

    function copiedRequest() { sendStatus.textContent = 'Скопійовано. Вставте текст у повідомлення Direct.'; }

    function copyByHand() {
      output.hidden = false;
      output.focus();
      output.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (ok) copiedRequest();
      else sendStatus.textContent = 'Не вдалося скопіювати. Виділіть текст і скопіюйте вручну.';
    }

    // посилання саме відкриває Direct, тут лише копіюємо
    document.getElementById('book-direct').addEventListener('click', function () {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return copyByHand();
      navigator.clipboard.writeText(output.value).then(copiedRequest, copyByHand);
    });

    hours();
    days();
    who.hidden = false;
    check.hidden = false;
    document.getElementById('book-cta').hidden = false;
    refresh = update;
    render();

    // усі кнопки "Записатися" ведуть до вибору; без скрипту — на Altegio
    all('[data-book]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        var target = document.getElementById('prais');
        if (hasDialog && sheet.open) {
          sheet.close();
          // після закриття вікна фокус повертається, тому прокручуємо наступним кроком
          window.setTimeout(function () { scrollTo(target); }, 50);
        } else {
          scrollTo(target);
        }
      });
    });
  });

  // ---------- перегляд фото ----------
  safe(function () {
    if (typeof HTMLDialogElement !== 'function') return;
    var zoom = document.getElementById('zoom');
    var image = document.getElementById('zoom-img');
    var caption = document.getElementById('zoom-cap');
    all('[data-zoom]').forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        image.src = link.getAttribute('href');
        image.alt = link.querySelector('img').alt;
        caption.textContent = link.getAttribute('data-caption') || '';
        zoom.showModal();
        if (!calm && image.animate) {
          image.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }],
            { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      });
    });
    zoom.addEventListener('click', function () { zoom.close(); });
  });

  // ---------- галерея-віяло ----------
  safe(function () {
    var strip = document.querySelector('.fan');
    if (!strip) return;
    var tiles = all('.tile', strip);

    function middleOf(tile) { return tile.offsetLeft + tile.offsetWidth / 2; }

    function fan() {
      if (calm) return;
      var middle = strip.scrollLeft + strip.clientWidth / 2;
      tiles.forEach(function (tile) {
        var d = Math.max(-2, Math.min(2, (middleOf(tile) - middle) / tile.offsetWidth));
        var far = Math.abs(d);
        tile.style.transform = 'translateY(' + (far * 16).toFixed(1) + 'px) rotate(' + (d * 4.5).toFixed(2) + 'deg) scale(' + (1 - far * .07).toFixed(3) + ')';
      });
    }

    function current() {
      var middle = strip.scrollLeft + strip.clientWidth / 2;
      var best = 0;
      tiles.forEach(function (tile, i) {
        if (Math.abs(middleOf(tile) - middle) < Math.abs(middleOf(tiles[best]) - middle)) best = i;
      });
      return best;
    }

    function positionOf(index) { return middleOf(tiles[index]) - strip.clientWidth / 2; }

    var nav = make('div', 'fan__nav');
    [[-1, '‹', 'Попереднє фото'], [1, '›', 'Наступне фото']].forEach(function (item) {
      var button = make('button', '', item[1]);
      button.type = 'button';
      button.setAttribute('aria-label', item[2]);
      button.addEventListener('click', function () {
        var next = (current() + item[0] + tiles.length) % tiles.length;
        strip.scrollTo({ left: positionOf(next), behavior: calm ? 'auto' : 'smooth' });
      });
      nav.appendChild(button);
    });
    strip.parentNode.insertBefore(nav, strip.nextSibling);
    strip.classList.add('has-nav');

    strip.scrollLeft = positionOf(window.innerWidth >= 900 ? 2 : 1);
    fan();
    strip.addEventListener('scroll', onFrame(fan), { passive: true });
    window.addEventListener('resize', onFrame(fan));
  });

  // ---------- рух під час прокручування: шлях і смуга настрою ----------
  safe(function () {
    if (calm) return;
    var route = document.querySelector('.route');
    var steps = route ? all('li', route) : [];
    var mood = document.querySelector('.mood');
    var photo = mood ? mood.querySelector('img') : null;

    function update() {
      var view = window.innerHeight;
      if (photo) {
        var m = mood.getBoundingClientRect();
        if (m.bottom > 0 && m.top < view) {
          var k = (m.top + m.height / 2 - view / 2) / (view / 2 + m.height / 2);
          photo.style.transform = 'translate3d(0,' + (k * m.height * -.1).toFixed(1) + 'px,0)';
        }
      }
      if (!route) return;
      var box = route.getBoundingClientRect();
      var done = Math.max(0, Math.min(1, (view * .72 - box.top) / box.height));
      route.style.setProperty('--p', done.toFixed(3));
      steps.forEach(function (step) {
        step.classList.toggle('lit', done * box.height > step.offsetTop + 20);
      });
    }

    var request = onFrame(update);
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();
  });

  // ---------- поява під час прокручування ----------
  safe(function () {
    if (calm || !('IntersectionObserver' in window)) return;
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        seen.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    all('.cut, .head, .work, .fan, .mood, .shot, .creed, .shelf li, .route li, .bigphone, .bigbook, .footer__name')
      .forEach(function (element) { seen.observe(element); });

    // поза екраном перший блок не анімується
    var hero = document.querySelector('.hero');
    new IntersectionObserver(function (entries) {
      hero.classList.toggle('paused', !entries[0].isIntersecting);
    }).observe(hero);
  });

  // ---------- чи відчинено зараз за графіком (10:00–21:00, Київ) ----------
  safe(function () {
    var box = document.querySelector('[data-open]');
    if (!box || !window.Intl) return;
    var hour = parseInt(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Kiev' }).format(new Date()), 10) % 24;
    box.textContent = hour >= 10 && hour < 21 ? 'За графіком зараз відчинено' : 'За графіком зараз зачинено';
    box.hidden = false;
  });
})();
