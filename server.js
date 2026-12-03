
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    game: 'EMPIRE FRONT'
  });
});

// فهرست کشورهای قابل انتخاب
const countries = [
  ['ایران','🇮🇷'],['آمریکا','🇺🇸'],['روسیه','🇷🇺'],
  ['چین','🇨🇳'],['آلمان','🇩🇪'],['فرانسه','🇫🇷'],
  ['بریتانیا','🇬🇧'],['ژاپن','🇯🇵'],['ترکیه','🇹🇷'],
  ['هند','🇮🇳'],['پاکستان','🇵🇰'],['افغانستان','🇦🇫'],
  ['عراق','🇮🇶'],['عربستان','🇸🇦'],['مصر','🇪🇬'],
  ['برزیل','🇧🇷'],['کانادا','🇨🇦'],['استرالیا','🇦🇺'],
  ['ایتالیا','🇮🇹'],['اسپانیا','🇪🇸'],['اوکراین','🇺🇦'],
  ['لهستان','🇵🇱'],['کره جنوبی','🇰🇷'],['اندونزی','🇮🇩'],
  ['مکزیک','🇲🇽'],['آرژانتین','🇦🇷'],
  ['آفریقای جنوبی','🇿🇦'],['نروژ','🇳🇴'],
  ['سوئد','🇸🇪'],['فنلاند','🇫🇮'],['یونان','🇬🇷'],
  ['هلند','🇳🇱'],['سوئیس','🇨🇭'],['نیجریه','🇳🇬'],
  ['اتیوپی','🇪🇹'],['مراکش','🇲🇦'],['تایلند','🇹🇭'],
  ['ویتنام','🇻🇳'],['نیوزیلند','🇳🇿'],['شیلی','🇨🇱'],
  ['کلمبیا','🇨🇴'],['پرتغال','🇵🇹'],['رومانی','🇷🇴'],
  ['بلژیک','🇧🇪'],['اتریش','🇦🇹'],['کره شمالی','🇰🇵'],
  ['سوریه','🇸🇾'],['اردن','🇯🇴'],['امارات','🇦🇪'],
  ['قطر','🇶🇦']
].map(([name, flag]) => ({ name, flag }));

const rooms = new Map();
const socketPlayers = new Map();

function clean(value, max = 24) {
  return String(value || '').trim().slice(0, max);
}

function makeCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function findPlayer(room, playerId) {
  return room.players.get(playerId);
}

// اطلاعات عمومی لابی
// منابع و دارایی‌های خصوصی در این بخش قرار نمی‌گیرند.
function publicRoom(room) {
  return {
    code: room.code,
    name: room.name,
    capacity: room.capacity,
    started: room.started,
    players: [...room.players.values()].map(player => ({
      name: player.name,
      country: player.country
    }))
  };
}

// اطلاعات خصوصی فقط برای صاحب همان کشور
function sendPrivate(socket, player) {
  if (!socket || !player) return;

  socket.emit('privateState', {
    country: player.country,
    resources: { ...player.resources },
    population: player.population,
    housing: player.housing,
    buildings: [...player.buildings],
    money: player.money
  });
}

// به‌روزرسانی لابی و اطلاعات خصوصی بازیکنان
function refreshRoom(room) {
  io.to(room.code).emit('roomState', publicRoom(room));

  for (const player of room.players.values()) {
    const playerSocket = player.socketId
      ? io.sockets.sockets.get(player.socketId)
      : null;

    sendPrivate(playerSocket, player);
  }
}

function reply(ack, ok, message, extra = {}) {
  if (typeof ack === 'function') {
    ack({
      ok,
      message,
      ...extra
    });
  }
}

io.on('connection', socket => {

  // ساخت لابی جدید
  socket.on('createLobby', (
    { playerId, playerName, lobbyName, capacity },
    ack
  ) => {

    playerId = clean(playerId, 80);
    playerName = clean(playerName, 24);
    lobbyName = clean(lobbyName, 32) || 'جهان جدید';

    capacity = Math.max(
      2,
      Math.min(50, Number(capacity) || 10)
    );

    if (!playerId || !playerName) {
      return reply(ack, false, 'نام بازیکن معتبر نیست.');
    }

    let code;

    do {
      code = makeCode();
    } while (rooms.has(code));

    const room = {
      code,
      name: lobbyName,
      capacity,
      ownerId: playerId,
      started: false,
      players: new Map()
    };

    const player = {
      id: playerId,
      name: playerName,
      country: null,
      socketId: socket.id,

      money: 500,
      population: 10,
      housing: 20,

      resources: {
        wood: 100,
        stone: 80,
        wheat: 100,
        iron: 0,
        gold: 100
      },

      buildings: []
    };

    room.players.set(playerId, player);
    rooms.set(code, room);

    socket.join(code);
    socketPlayers.set(socket.id, {
      code,
      playerId
    });

    refreshRoom(room);

    reply(ack, true, 'لابی ساخته شد.', {
      code,
      room: publicRoom(room)
    });
  });

  // ورود به لابی
  socket.on('joinLobby', (
    { code, playerId, playerName },
    ack
  ) => {

    code = clean(code, 12).toUpperCase();
    playerId = clean(playerId, 80);
    playerName = clean(playerName, 24);

    const room = rooms.get(code);

    if (!room) {
      return reply(ack, false, 'این کد لابی پیدا نشد.');
    }

    if (!playerId || !playerName) {
      return reply(ack, false, 'نام بازیکن معتبر نیست.');
    }

    if (room.started) {
      return reply(ack, false, 'این مسابقه قبلاً شروع شده است.');
    }

    let player = findPlayer(room, playerId);

    if (!player && room.players.size >= room.capacity) {
      return reply(ack, false, 'ظرفیت لابی تکمیل است.');
    }

    if (!player) {
      player = {
        id: playerId,
        name: playerName,
        country: null,
        socketId: socket.id,

        money: 500,
        population: 10,
        housing: 20,

        resources: {
          wood: 100,
          stone: 80,
          wheat: 100,
          iron: 0,
          gold: 100
        },

        buildings: []
      };

      room.players.set(playerId, player);
    } else {
      player.socketId = socket.id;
      player.name = playerName;
    }

    socket.join(code);

    socketPlayers.set(socket.id, {
      code,
      playerId
    });

    refreshRoom(room);

    reply(ack, true, 'وارد لابی شدی.', {
      code,
      room: publicRoom(room)
    });
  });

  // انتخاب کشور
  socket.on('chooseCountry', ({ country }, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);
    const player = room && findPlayer(room, link.playerId);

    if (!room || !player) {
      return reply(ack, false, 'ابتدا وارد لابی شو.');
    }

    if (room.started) {
      return reply(ack, false, 'انتخاب کشور بعد از شروع بسته است.');
    }

    if (!countries.some(c => c.name === country)) {
      return reply(ack, false, 'این کشور در فهرست نیست.');
    }

    const owner = [...room.players.values()].find(
      p => p.country === country && p.id !== player.id
    );

    if (owner) {
      return reply(
        ack,
        false,
        'این کشور را بازیکن دیگری انتخاب کرده است.'
      );
    }

    player.country = country;

    refreshRoom(room);

    reply(ack, true, 'کشور انتخاب شد.');
  });

  // آزادکردن کشور
  socket.on('releaseCountry', (_data, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);
    const player = room && findPlayer(room, link.playerId);

    if (!room || !player) {
      return reply(ack, false, 'ابتدا وارد لابی شو.');
    }

    if (room.started) {
      return reply(
        ack,
        false,
        'بعد از شروع مسابقه نمی‌توان کشور را عوض کرد.'
      );
    }

    player.country = null;

    refreshRoom(room);

    reply(ack, true, 'کشور آزاد شد.');
  });

  // شروع مسابقه فقط توسط سازنده
  socket.on('startGame', (_data, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);

    if (!room) {
      return reply(ack, false, 'لابی پیدا نشد.');
    }

    if (room.ownerId !== link.playerId) {
      return reply(
        ack,
        false,
        'فقط سازنده لابی می‌تواند بازی را شروع کند.'
      );
    }

    if (room.started) {
      return reply(ack, false, 'مسابقه قبلاً شروع شده است.');
    }

    const missing = [...room.players.values()].filter(
      player => !player.country
    );

    if (missing.length) {
      return reply(
        ack,
        false,
        'همه بازیکنان باید کشور انتخاب کنند.'
      );
    }

    room.started = true;

    refreshRoom(room);

    reply(ack, true, 'مسابقه شروع شد.');
  });

  // خرید آهن
  socket.on('buyIron', (_data, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);
    const player = room && findPlayer(room, link.playerId);

    if (!room || !player || !room.started) {
      return reply(
        ack,
        false,
        'ابتدا مسابقه باید شروع شود.'
      );
    }

    const cost = 20;

    if (player.money < cost) {
      return reply(ack, false, 'طلای کافی نداری.');
    }

    player.money -= cost;
    player.resources.iron += 10;

    refreshRoom(room);

    reply(ack, true, '۱۰ واحد آهن خریداری شد.');
  });

  // ساخت خانه
  socket.on('buildHouse', (_data, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);
    const player = room && findPlayer(room, link.playerId);

    if (!room || !player || !room.started) {
      return reply(
        ack,
        false,
        'ابتدا مسابقه باید شروع شود.'
      );
    }

    if (
      player.resources.wood < 20 ||
      player.resources.stone < 15
    ) {
      return reply(
        ack,
        false,
        'چوب یا سنگ کافی نداری.'
      );
    }

    player.resources.wood -= 20;
    player.resources.stone -= 15;

    player.housing += 5;
    player.buildings.push('خانه');

    refreshRoom(room);

    reply(
      ack,
      true,
      'خانه ساخته شد و ظرفیت مسکن ۵ نفر افزایش یافت.'
    );
  });

  // خروج از لابی
  socket.on('leaveLobby', (_data, ack) => {

    const link = socketPlayers.get(socket.id);
    const room = link && rooms.get(link.code);

    if (room) {
      room.players.delete(link.playerId);
      socket.leave(room.code);

      if (room.players.size === 0) {
        rooms.delete(room.code);
      } else {

        if (room.ownerId === link.playerId) {
          room.ownerId = room.players.keys().next().value;
        }

        refreshRoom(room);
      }
    }

    socketPlayers.delete(socket.id);

    reply(ack, true, 'از لابی خارج شدی.');
  });

  // قطع اتصال بازیکن
  socket.on('disconnect', () => {

    const link = socketPlayers.get(socket.id);

    if (link) {
      const room = rooms.get(link.code);
      const player = room && findPlayer(room, link.playerId);

      if (player && player.socketId === socket.id) {
        player.socketId = null;
      }
    }

    socketPlayers.delete(socket.id);
  });

});

// اجرای سرور
server.listen(PORT, '0.0.0.0', () => {
  console.log(`EMPIRE FRONT running on port ${PORT}`);
});
