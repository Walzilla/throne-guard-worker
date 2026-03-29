const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // POST /account/signup — { username, pin }
      if (path === '/account/signup' && request.method === 'POST') {
        const { username, pin } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);
        if (username.length < 2 || username.length > 20) return json({ error: 'Username must be 2-20 characters' }, 400);
        if (!/^\d{4,8}$/.test(pin)) return json({ error: 'PIN must be 4-8 digits' }, 400);

        const key = 'user:' + username.toLowerCase();
        const existing = await env.SAVE_DATA.get(key);
        if (existing) return json({ error: 'Username already taken' }, 409);

        const account = {
          username: username,
          pin: pin,
          saveData: null,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };

        await env.SAVE_DATA.put(key, JSON.stringify(account));
        return json({ ok: true, username: username });
      }

      // POST /account/login — { username, pin }
      if (path === '/account/login' && request.method === 'POST') {
        const { username, pin } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        return json({ ok: true, username: account.username, saveData: account.saveData });
      }

      // PUT /account/save — { username, pin, saveData }
      if (path === '/account/save' && request.method === 'PUT') {
        const { username, pin, saveData } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        account.saveData = saveData;
        account.updatedAt = Date.now();

        await env.SAVE_DATA.put(key, JSON.stringify(account));
        return json({ ok: true });
      }

      // GET /account/load?username=X&pin=Y
      if (path === '/account/load' && request.method === 'GET') {
        const username = url.searchParams.get('username');
        const pin = url.searchParams.get('pin');
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        return json({ ok: true, saveData: account.saveData });
      }

      // DELETE /account — { username, pin }
      if (path === '/account' && request.method === 'DELETE') {
        const { username, pin } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        await env.SAVE_DATA.delete(key);
        return json({ ok: true });
      }

      // POST /admin/give-gems — { adminPin, username, amount }
      if (path === '/admin/give-gems' && request.method === 'POST') {
        const { adminPin, username, amount } = await request.json();
        if (adminPin !== '0503') return json({ error: 'Unauthorized' }, 403);
        if (!username || !amount) return json({ error: 'Username and amount required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.saveData) {
          const save = typeof account.saveData === 'string' ? JSON.parse(account.saveData) : account.saveData;
          save.gems = (save.gems || 0) + parseInt(amount);
          account.saveData = JSON.stringify(save);
        } else {
          account.saveData = JSON.stringify({ gems: parseInt(amount) });
        }
        account.updatedAt = Date.now();
        await env.SAVE_DATA.put(key, JSON.stringify(account));
        return json({ ok: true, gemsAdded: parseInt(amount) });
      }

      // POST /admin/skip-stage — { adminPin, username, stage }
      if (path === '/admin/skip-stage' && request.method === 'POST') {
        const { adminPin, username, stage } = await request.json();
        if (adminPin !== '0503') return json({ error: 'Unauthorized' }, 403);
        if (!username || !stage) return json({ error: 'Username and stage required' }, 400);

        const key = 'user:' + username.toLowerCase();
        const raw = await env.SAVE_DATA.get(key);
        if (!raw) return json({ error: 'Account not found' }, 404);

        const account = JSON.parse(raw);
        if (account.saveData) {
          const save = typeof account.saveData === 'string' ? JSON.parse(account.saveData) : account.saveData;
          save.highestStageCompleted = parseInt(stage);
          account.saveData = JSON.stringify(save);
        } else {
          account.saveData = JSON.stringify({ highestStageCompleted: parseInt(stage) });
        }
        account.updatedAt = Date.now();
        await env.SAVE_DATA.put(key, JSON.stringify(account));
        return json({ ok: true, stageSet: parseInt(stage) });
      }

      // ---- FRIENDS ENDPOINTS ----

      // POST /friends/add — { username, pin, friendUsername }
      if (path === '/friends/add' && request.method === 'POST') {
        const { username, pin, friendUsername } = await request.json();
        if (!username || !pin || !friendUsername) return json({ error: 'Username, PIN, and friendUsername required' }, 400);
        if (username.toLowerCase() === friendUsername.toLowerCase()) return json({ error: 'Cannot add yourself' }, 400);

        // Verify user credentials
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        // Verify friend exists
        const friendKey = 'user:' + friendUsername.toLowerCase();
        const friendRaw = await env.SAVE_DATA.get(friendKey);
        if (!friendRaw) return json({ error: 'Friend account not found' }, 404);
        const friendAccount = JSON.parse(friendRaw);

        // Add friend to user's list (both ways)
        if (!userAccount.friends) userAccount.friends = [];
        if (!friendAccount.friends) friendAccount.friends = [];

        const alreadyFriends = userAccount.friends.some(f => f.toLowerCase() === friendUsername.toLowerCase());
        if (alreadyFriends) return json({ error: 'Already friends' }, 409);

        userAccount.friends.push(friendAccount.username);
        userAccount.updatedAt = Date.now();
        await env.SAVE_DATA.put(userKey, JSON.stringify(userAccount));

        // Add reverse
        const alreadyReverse = friendAccount.friends.some(f => f.toLowerCase() === username.toLowerCase());
        if (!alreadyReverse) {
          friendAccount.friends.push(userAccount.username);
          friendAccount.updatedAt = Date.now();
          await env.SAVE_DATA.put(friendKey, JSON.stringify(friendAccount));
        }

        return json({ ok: true });
      }

      // GET /friends/list?username=X&pin=Y
      if (path === '/friends/list' && request.method === 'GET') {
        const username = url.searchParams.get('username');
        const pin = url.searchParams.get('pin');
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const friends = userAccount.friends || [];
        const friendList = [];

        for (const friendName of friends) {
          const fKey = 'user:' + friendName.toLowerCase();
          const fRaw = await env.SAVE_DATA.get(fKey);
          if (!fRaw) continue;
          const fAccount = JSON.parse(fRaw);
          let fSave = null;
          if (fAccount.saveData) {
            fSave = typeof fAccount.saveData === 'string' ? JSON.parse(fAccount.saveData) : fAccount.saveData;
          }
          friendList.push({
            username: fAccount.username,
            highestStageCompleted: fSave ? (fSave.highestStageCompleted || 0) : 0,
            prestigeLevel: fSave ? (fSave.prestigeLevel || 0) : 0,
            endlessBest: fSave ? (fSave.stats && fSave.stats.endlessBest || 0) : 0
          });
        }

        return json({ ok: true, friends: friendList });
      }

      // ---- PvP ENDPOINTS ----

      // POST /pvp/find-match — { username, pin, fighters: [...ids] }
      if (path === '/pvp/find-match' && request.method === 'POST') {
        const { username, pin, fighters } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        // Verify credentials
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        // Check for open match
        const waitingRaw = await env.SAVE_DATA.get('pvp:waiting');
        let waiting = waitingRaw ? JSON.parse(waitingRaw) : null;

        // If waiting match exists and it's not from the same player and not expired (60s)
        if (waiting && waiting.username.toLowerCase() !== username.toLowerCase() && (Date.now() - waiting.createdAt < 60000)) {
          // Join match
          const matchId = waiting.matchId;
          const matchData = {
            matchId,
            player1: waiting.username,
            player1Fighters: waiting.fighters,
            player2: username,
            player2Fighters: fighters || [],
            scores: {},
            createdAt: waiting.createdAt,
            updatedAt: Date.now()
          };
          await env.SAVE_DATA.put('pvp:match:' + matchId, JSON.stringify(matchData), { expirationTtl: 3600 });
          await env.SAVE_DATA.delete('pvp:waiting');
          return json({ matchId, opponent: waiting.username, opponentFighters: waiting.fighters || [] });
        }

        // No valid waiting match — create one
        const matchId = 'pvp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        const newWaiting = {
          matchId,
          username,
          fighters: fighters || [],
          createdAt: Date.now()
        };
        await env.SAVE_DATA.put('pvp:waiting', JSON.stringify(newWaiting), { expirationTtl: 120 });
        return json({ matchId, waiting: true });
      }

      // POST /pvp/cancel-wait — { username, pin }
      if (path === '/pvp/cancel-wait' && request.method === 'POST') {
        const { username, pin } = await request.json();
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const waitingRaw = await env.SAVE_DATA.get('pvp:waiting');
        if (waitingRaw) {
          const waiting = JSON.parse(waitingRaw);
          if (waiting.username.toLowerCase() === username.toLowerCase()) {
            await env.SAVE_DATA.delete('pvp:waiting');
          }
        }
        return json({ ok: true });
      }

      // POST /pvp/submit-score — { username, pin, matchId, score }
      if (path === '/pvp/submit-score' && request.method === 'POST') {
        const { username, pin, matchId, score } = await request.json();
        if (!username || !pin || !matchId) return json({ error: 'Missing fields' }, 400);

        // Verify credentials
        const userKey2 = 'user:' + username.toLowerCase();
        const userRaw2 = await env.SAVE_DATA.get(userKey2);
        if (!userRaw2) return json({ error: 'Account not found' }, 404);
        const userAccount2 = JSON.parse(userRaw2);
        if (userAccount2.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const matchRaw = await env.SAVE_DATA.get('pvp:match:' + matchId);
        if (!matchRaw) return json({ error: 'Match not found' }, 404);

        const match = JSON.parse(matchRaw);
        match.scores[username.toLowerCase()] = score;
        match.updatedAt = Date.now();
        await env.SAVE_DATA.put('pvp:match:' + matchId, JSON.stringify(match), { expirationTtl: 3600 });

        // Check if opponent already submitted
        const opponentName = match.player1.toLowerCase() === username.toLowerCase() ? match.player2 : match.player1;
        const opponentScore = match.scores[opponentName.toLowerCase()];

        if (opponentScore !== undefined) {
          return json({ ok: true, opponentScore, opponentName });
        }
        return json({ ok: true, waiting: true });
      }

      // GET /pvp/result?matchId=X&username=Y&pin=Z
      if (path === '/pvp/result' && request.method === 'GET') {
        const username = url.searchParams.get('username');
        const pin = url.searchParams.get('pin');
        const matchId = url.searchParams.get('matchId');
        if (!username || !pin || !matchId) return json({ error: 'Missing fields' }, 400);

        // Verify credentials
        const userKey3 = 'user:' + username.toLowerCase();
        const userRaw3 = await env.SAVE_DATA.get(userKey3);
        if (!userRaw3) return json({ error: 'Account not found' }, 404);
        const userAccount3 = JSON.parse(userRaw3);
        if (userAccount3.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const matchRaw2 = await env.SAVE_DATA.get('pvp:match:' + matchId);
        if (!matchRaw2) return json({ error: 'Match not found' }, 404);

        const match2 = JSON.parse(matchRaw2);
        const myScore = match2.scores[username.toLowerCase()];
        const opponentName2 = match2.player1.toLowerCase() === username.toLowerCase() ? match2.player2 : match2.player1;
        const opponentScore2 = match2.scores[opponentName2.toLowerCase()];

        if (myScore !== undefined && opponentScore2 !== undefined) {
          return json({ complete: true, myScore, opponentScore: opponentScore2, opponentName: opponentName2 });
        }
        return json({ complete: false });
      }

      // ---- LEADERBOARD ENDPOINTS ----

      // POST /leaderboard/submit — { username, pin, score }
      if (path === '/leaderboard/submit' && request.method === 'POST') {
        const { username, pin, score } = await request.json();
        if (!username || !pin || score === undefined) return json({ error: 'Username, PIN, and score required' }, 400);

        // Verify credentials
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        // Get current leaderboard
        const lbRaw = await env.SAVE_DATA.get('leaderboard');
        let leaderboard = lbRaw ? JSON.parse(lbRaw) : [];

        // Check if player already has an entry
        const existing = leaderboard.find(e => e.username.toLowerCase() === username.toLowerCase());
        if (existing) {
          if (score > existing.score) {
            existing.score = score;
            existing.date = new Date().toISOString();
          } else {
            return json({ ok: true, message: 'Existing score is higher', leaderboard: leaderboard.sort((a, b) => b.score - a.score).slice(0, 10) });
          }
        } else {
          leaderboard.push({ username, score, date: new Date().toISOString() });
        }

        // Sort by score descending
        leaderboard.sort((a, b) => b.score - a.score);

        await env.SAVE_DATA.put('leaderboard', JSON.stringify(leaderboard));
        return json({ ok: true, leaderboard: leaderboard.slice(0, 10) });
      }

      // GET /leaderboard — returns top 10 scores
      if (path === '/leaderboard' && request.method === 'GET') {
        const lbRaw = await env.SAVE_DATA.get('leaderboard');
        let leaderboard = lbRaw ? JSON.parse(lbRaw) : [];

        // Sort real entries by score descending
        leaderboard.sort((a, b) => b.score - a.score);

        // Take top 10 real entries
        let top10 = leaderboard.slice(0, 10);

        // If fewer than 10, fill with AI entries
        if (top10.length < 10) {
          const aiNames = ["DragonSlayer", "SirLancelot", "WizardKing", "ShadowBlade", "IronFist", "StormRider", "ThornGuard", "NightWatch", "FrostBane", "CrimsonKnight"];
          const aiScores = [25, 22, 20, 18, 16, 15, 13, 12, 10, 8];
          const usedNames = new Set(top10.map(e => e.username.toLowerCase()));
          let aiIdx = 0;
          while (top10.length < 10 && aiIdx < aiNames.length) {
            if (!usedNames.has(aiNames[aiIdx].toLowerCase())) {
              top10.push({ username: aiNames[aiIdx], score: aiScores[aiIdx], date: null, ai: true });
            }
            aiIdx++;
          }
          // Re-sort: real players rank above AI players with same score
          top10.sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (a.ai && !b.ai) return 1;
            if (!a.ai && b.ai) return -1;
            return 0;
          });
          top10 = top10.slice(0, 10);
        }

        return json({ leaderboard: top10 });
      }

      // ---- GIFT ENDPOINTS ----

      // POST /gift/send — { username, pin, recipientUsername, towerId }
      if (path === '/gift/send' && request.method === 'POST') {
        const { username, pin, recipientUsername, towerId } = await request.json();
        if (!username || !pin || !recipientUsername || !towerId) return json({ error: 'Missing fields' }, 400);

        // Verify sender credentials
        const senderKey = 'user:' + username.toLowerCase();
        const senderRaw = await env.SAVE_DATA.get(senderKey);
        if (!senderRaw) return json({ error: 'Sender account not found' }, 404);
        const senderAccount = JSON.parse(senderRaw);
        if (senderAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        // Verify recipient exists
        const recipientKey = 'user:' + recipientUsername.toLowerCase();
        const recipientRaw = await env.SAVE_DATA.get(recipientKey);
        if (!recipientRaw) return json({ error: 'Recipient not found' }, 404);

        if (username.toLowerCase() === recipientUsername.toLowerCase()) return json({ error: 'Cannot gift to yourself' }, 400);

        // Get or create gift inbox for recipient
        const giftKey = 'gift:' + recipientUsername.toLowerCase();
        const giftRaw = await env.SAVE_DATA.get(giftKey);
        let gifts = giftRaw ? JSON.parse(giftRaw) : [];

        const giftId = 'gift_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        gifts.push({
          giftId,
          senderUsername: username,
          towerId,
          sentAt: Date.now()
        });

        await env.SAVE_DATA.put(giftKey, JSON.stringify(gifts));
        return json({ ok: true, giftId });
      }

      // GET /gift/inbox?username=X&pin=Y
      if (path === '/gift/inbox' && request.method === 'GET') {
        const username = url.searchParams.get('username');
        const pin = url.searchParams.get('pin');
        if (!username || !pin) return json({ error: 'Username and PIN required' }, 400);

        // Verify credentials
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const giftKey = 'gift:' + username.toLowerCase();
        const giftRaw = await env.SAVE_DATA.get(giftKey);
        const gifts = giftRaw ? JSON.parse(giftRaw) : [];

        return json({ gifts });
      }

      // POST /gift/claim — { username, pin, giftId }
      if (path === '/gift/claim' && request.method === 'POST') {
        const { username, pin, giftId } = await request.json();
        if (!username || !pin || !giftId) return json({ error: 'Missing fields' }, 400);

        // Verify credentials
        const userKey = 'user:' + username.toLowerCase();
        const userRaw = await env.SAVE_DATA.get(userKey);
        if (!userRaw) return json({ error: 'Account not found' }, 404);
        const userAccount = JSON.parse(userRaw);
        if (userAccount.pin !== pin) return json({ error: 'Wrong PIN' }, 401);

        const giftKey = 'gift:' + username.toLowerCase();
        const giftRaw = await env.SAVE_DATA.get(giftKey);
        let gifts = giftRaw ? JSON.parse(giftRaw) : [];

        const giftIndex = gifts.findIndex(g => g.giftId === giftId);
        if (giftIndex === -1) return json({ error: 'Gift not found' }, 404);

        const gift = gifts[giftIndex];
        gifts.splice(giftIndex, 1);

        await env.SAVE_DATA.put(giftKey, JSON.stringify(gifts));
        return json({ ok: true, towerId: gift.towerId });
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      return json({ error: 'Server error: ' + e.message }, 500);
    }
  }
};
