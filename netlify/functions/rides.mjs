import { getUser } from '@netlify/identity';
import { getDatabase } from '@netlify/database';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

function mapRide(r) {
  return {
    id: r.id,
    pickup: r.pickup,
    destination: r.destination,
    note: r.note || '',
    status: r.driver_id ? 'Accepted' : 'Requested',
    createdAt: r.created_at,
  };
}

// The accounts row is created on first use, with the role chosen at sign-up
// (stored in Identity user metadata). Afterwards the database role wins.
async function ensureAccount(db, user) {
  const wanted = user.userMetadata?.role === 'driver' ? 'driver' : 'passenger';
  const inserted = await db.sql`
    INSERT INTO accounts (id, role) VALUES (${user.id}, ${wanted})
    ON CONFLICT (id) DO NOTHING
    RETURNING role
  `;
  if (inserted.length) return inserted[0].role;
  const existing = await db.sql`SELECT role FROM accounts WHERE id = ${user.id}`;
  return existing[0]?.role || wanted;
}

export default async (req) => {
  const user = await getUser();
  if (!user) return json({ error: 'Please log in first.' }, 401);

  const db = getDatabase();
  const role = await ensureAccount(db, user);

  if (req.method === 'GET') {
    const rows =
      role === 'driver'
        ? await db.sql`
            SELECT * FROM rides
            WHERE driver_id IS NULL OR driver_id = ${user.id}
            ORDER BY created_at DESC
          `
        : await db.sql`
            SELECT * FROM rides
            WHERE passenger_id = ${user.id}
            ORDER BY created_at DESC
          `;
    return json({ rides: rows.map(mapRide), role });
  }

  if (req.method === 'POST') {
    if (role !== 'passenger') return json({ error: 'Only passenger accounts can request rides.' }, 403);
    const body = await req.json().catch(() => ({}));
    const pickup = String(body.pickup || '').trim().slice(0, 180);
    const destination = String(body.destination || '').trim().slice(0, 180);
    if (!pickup || !destination) return json({ error: 'Pickup and destination are required.' }, 400);
    const note = String(body.note || '').slice(0, 300);
    const [ride] = await db.sql`
      INSERT INTO rides (passenger_id, pickup, destination, note)
      VALUES (${user.id}, ${pickup}, ${destination}, ${note})
      RETURNING *
    `;
    return json({ ride: mapRide(ride) }, 201);
  }

  if (req.method === 'PATCH') {
    if (role !== 'driver') return json({ error: 'Driver account required.' }, 403);
    const body = await req.json().catch(() => ({}));
    if (body.status !== 'Accepted') return json({ error: 'Unsupported status.' }, 400);
    const [ride] = await db.sql`
      UPDATE rides SET driver_id = ${user.id}, accepted_at = now()
      WHERE id = ${String(body.id || '')} AND driver_id IS NULL
      RETURNING *
    `;
    if (!ride) {
      const existing = await db.sql`SELECT id FROM rides WHERE id = ${String(body.id || '')}`;
      return existing.length
        ? json({ error: 'This request has already been accepted.' }, 409)
        : json({ error: 'Ride request not found.' }, 404);
    }
    return json({ ride: mapRide(ride) });
  }

  return json({ error: 'Method not allowed.' }, 405);
};
