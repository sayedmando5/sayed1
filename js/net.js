// اتصال ندّ لندّ — يشتغل على Vercel من غير سيرفر
const PREFIX = 'swy-v2-';

function code4() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function createNet(handlers) {
  const h = handlers || {};
  const net = {
    peer: null,
    conn: null,
    code: null,
    isHost: false,
    ready: false,
    _send(msg) {
      if (net.conn && net.conn.open) {
        try { net.conn.send(msg); } catch {}
      }
    },
    send(type, data) { net._send({ type, data }); },
    destroy() {
      try { net.conn && net.conn.close(); } catch {}
      try { net.peer && net.peer.destroy(); } catch {}
      net.conn = null;
      net.peer = null;
    },
  };

  function wire(conn) {
    net.conn = conn;
    conn.on('open', () => {
      net.ready = true;
      if (h.onLink) h.onLink();
    });
    conn.on('data', (msg) => {
      if (!msg || !msg.type) return;
      if (h.onMsg) h.onMsg(msg.type, msg.data);
    });
    conn.on('close', () => {
      net.ready = false;
      if (h.onClose) h.onClose();
    });
    conn.on('error', () => {
      if (h.onError) h.onError('الاتصال وقع، جرّبوا كود جديد');
    });
  }

  function makePeer(id) {
    return new window.Peer(id, {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
  }

  net.host = () => new Promise((resolve, reject) => {
    net.destroy();
    net.isHost = true;
    const tryCode = (left) => {
      const code = code4();
      const peer = makePeer(PREFIX + code);
      net.peer = peer;
      const fail = (err) => {
        peer.destroy();
        if (left > 0 && String(err?.type || err?.message || '').includes('taken')) tryCode(left - 1);
        else reject(err || new Error('فشل إنشاء الغرفة'));
      };
      peer.on('error', fail);
      peer.on('open', () => {
        net.code = code;
        peer.on('connection', (conn) => {
          wire(conn);
          if (h.onJoin) h.onJoin();
        });
        resolve(code);
      });
    };
    tryCode(6);
  });

  net.join = (code) => new Promise((resolve, reject) => {
    net.destroy();
    net.isHost = false;
    net.code = String(code || '').replace(/\D/g, '').slice(0, 4);
    if (net.code.length < 4) return reject(new Error('الكود ناقص'));
    const peer = makePeer();
    net.peer = peer;
    peer.on('error', (err) => reject(err));
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + net.code, { reliable: true });
      wire(conn);
      const t = setTimeout(() => reject(new Error('ما لقيناش الغرفة. تأكد من الكود وأن سيد فاتح الصفحة')), 8000);
      conn.on('open', () => { clearTimeout(t); resolve(net.code); });
      conn.on('error', (e) => { clearTimeout(t); reject(e); });
    });
  });

  return net;
}
