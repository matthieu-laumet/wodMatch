const pool = require('../../db/db_config');
const { format } = require('date-fns');
const { fr } = require('date-fns/locale');
const dateOptions = { locale: fr, timeZone: 'Europe/Berlin' }

async function getWMUserById({ id_user }) {
  const results = await pool().query(`
    SELECT wmu.bio, has_seen_wodmatch_welcome, usm.id_search_mode, is_hidden, 
      ( SELECT json_agg(jsonb_build_object('id_fun_rep', ufr.id_fun_rep, 'description', ufr.description, 'label', fr.label))
        FROM wodmatch.user_fun_reps ufr
        JOIN wodmatch.fun_reps fr ON fr.id_fun_rep = ufr.id_fun_rep
        WHERE ufr.id_user = wmu.id_user
      ) AS user_fun_reps,
      ( SELECT json_agg(jsonb_build_object('id_level', ulv.id_level, 'icon', lv.icon, 'label', lv.label))
        FROM wodmatch.user_levels ulv
        JOIN wodmatch.levels lv ON lv.id_level = ulv.id_level
        WHERE ulv.id_user = wmu.id_user
      ) AS user_levels,
      ( SELECT json_agg(jsonb_build_object('id_skill', usk.id_skill, 'label', sk.label) ORDER BY usk.id_skill)
        FROM wodmatch.user_skills usk
        JOIN wodmatch.skills sk ON sk.id_skill = usk.id_skill
        WHERE usk.id_user = wmu.id_user
      ) AS user_skills
    FROM wodmatch.wm_users wmu
    JOIN wodmatch.user_search_modes usm ON usm.id_user = wmu.id_user
    WHERE wmu.id_user=$1
  ;`, [id_user]);
  return results.rows[0];
}

async function getWMgender({ id_user }) {
  const { rows } = await pool().query(
    `SELECT gender FROM wodmatch.wm_users WHERE id_user = $1`, [id_user]
  );
  return rows[0]?.gender ?? null;
}

async function upsertUserBio({ id_user, bio }) {
  const results = await pool().query(`
    INSERT INTO wodmatch.wm_users (id_user, bio, created_at, updated_at)
    VALUES ($1, $2, NOW(), NOW())
    ON CONFLICT (id_user) DO UPDATE 
      SET bio = EXCLUDED.bio, updated_at = NOW()
      WHERE wm_users.bio IS DISTINCT FROM EXCLUDED.bio
  ;`, [id_user, bio]);
  return results.rows;
}

async function updateSeenWelcomeUser({ has_seen_wodmatch_welcome, id_user }) {
  const results = await pool().query(`
    UPDATE wodmatch.wm_users SET has_seen_wodmatch_welcome=$1 WHERE id_user=$2
  `, [has_seen_wodmatch_welcome, id_user]);
  return results.rows;
}

async function getUserInfo({ id_user }) {
  const result = await pool({ bdd: 'WODZONE' }).query(
    `SELECT email, telephone FROM wodzone.users WHERE id=$1;`,
    [id_user]
  );
  if (result.rows.length === 0) throw Object.assign(new Error('User non trouvé...'), { status: 409 });
  return result.rows[0];
}

async function isEmailAlreadyUsed({ email }) {
  const result = await pool({ bdd: 'WODZONE' }).query(
    `SELECT email FROM wodzone.users WHERE lower(email)=$1;`,
    [email.toLowerCase()]
  );
  return result.rows.length > 0;
}

async function isTelephoneAlreadyUsed({ telephone }) {
  const result = await pool({ bdd: 'WODZONE' }).query(
    `SELECT telephone FROM wodzone.users WHERE telephone=$1;`,
    [telephone]
  );
  return result.rows.length > 0;
}

async function updateOneUserEmail({ email, id_user }) {
  const updated_at = new Date(format(new Date(), 'yyyy-MM-dd HH:mm:ss', dateOptions));
  const result = await pool({ bdd: 'WODZONE' }).query(
    `UPDATE wodzone.users SET email=$1, updated_at=$2 WHERE id=$3 RETURNING email;`,
    [email, updated_at, id_user]
  );
  return result.rows[0];
}

async function updateOneUserTelephone({ telephone, id_user }) {
  const updated_at = new Date(format(new Date(), 'yyyy-MM-dd HH:mm:ss', dateOptions));
  const result = await pool({ bdd: 'WODZONE' }).query(
    `UPDATE wodzone.users SET telephone=$1, updated_at=$2 WHERE id=$3 RETURNING telephone;`,
    [telephone, updated_at, id_user]
  );
  return result.rows[0];
}

async function updateHideOneUserProfile({ id_user, is_hidden }) {
  const updated_at = new Date(format(new Date(), 'yyyy-MM-dd HH:mm:ss', dateOptions));
  const result = await pool().query(
    `UPDATE wodmatch.wm_users SET is_hidden=$1, updated_at=$2 WHERE id_user=$3 RETURNING is_hidden;`,
    [is_hidden, updated_at, id_user]
  );
  return result.rows[0];
}


async function getAllBlockedAthletes({ id_user }) {
  const result = await pool().query(
    `SELECT id_blocked_user_contact, id_user, id_user_blocked, contact_fullname, updated_at,
      CASE WHEN id_user_blocked IS NULL THEN blocked_email ELSE NULL END AS blocked_email
    FROM wodmatch.blocked_user_contacts WHERE id_user=$1
    ;`, [id_user]
  );
  const blockedContacts = result.rows;

  // Récupérer les id_user_blocked non null pour aller chercher leurs infos club
  const blockedUserIds = blockedContacts.map(row => row.id_user_blocked).filter(id => id !== null);
  if (blockedUserIds.length === 0) return blockedContacts;

  const clubsResult = await pool({ bdd: 'WODZONE' }).query(
    `SELECT u.id, c.name as club_name FROM wodzone.users u
    LEFT JOIN wodzone.clubs c ON c.id_club = u.id_club
    WHERE u.id = ANY($1::int[])
    ;`, [blockedUserIds]
  );

  // Map id_user -> club_name pour un lookup rapide
  const clubMap = new Map(clubsResult.rows.map(row => [row.id, row.club_name]));

  return blockedContacts.map(row => ({
    ...row,
    club_name: row.id_user_blocked ? (clubMap.get(row.id_user_blocked) ?? null) : null,
  }));
}


async function verifyVisibilityAndGetEmail({ id_user, id_user_blocked }) {
  const result = await pool({ bdd: 'WODZONE' }).query(
    `WITH viewer AS (SELECT id_club FROM wodzone.users WHERE id = $2 )
    SELECT u.email, CONCAT(INITCAP(u.first_name), ' ', UPPER(u.last_name)) AS fullname FROM wodzone.users u
    LEFT JOIN wodzone.confidentialities cf ON cf.id_user = u.id
    CROSS JOIN viewer v
    WHERE
      u.id = $1
      AND COALESCE(cf.is_not_visible, false) = false
      AND (
        u.id_club = v.id_club
        OR NOT EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv WHERE ucv.id_user = u.id)
        OR EXISTS (
          SELECT 1 FROM wodzone.user_club_visibilities ucv 
          WHERE ucv.id_user = u.id  AND ucv.id_club = v.id_club
        )
      );`,
    [id_user_blocked, id_user]
  );
  const email = result?.rows[0]?.email;
  if (!email) throw Object.assign(new Error('Aucun email ne correspond'), { status: 401 });
  return { email, fullname: result.rows[0].fullname };
}

async function insertOneBlockedUser({ id_user, blocked_email, contact_fullname, id_user_blocked }) {
  await pool().query(
    `INSERT INTO wodmatch.blocked_user_contacts (id_user, blocked_email, contact_fullname, id_user_blocked)
    VALUES($1, $2, $3, $4)
    ON CONFLICT (id_user, blocked_email) 
    DO UPDATE SET contact_fullname = EXCLUDED.contact_fullname, updated_at = now(), id_user_blocked = EXCLUDED.id_user_blocked
    ;`, [id_user, blocked_email, contact_fullname, id_user_blocked]
  );
}

async function deleteOneBlockedUser({ id_user, id_blocked_user_contact }) {
  await pool().query(
    `DELETE FROM wodmatch.blocked_user_contacts WHERE id_user = $1 AND id_blocked_user_contact = $2`,
    [id_user, id_blocked_user_contact]
  );
}

async function getAllVisiblesAthleteLists({ id_user }) {
  const results = await pool({ bdd: 'WODZONE' }).query(
    `WITH base AS (
      SELECT
        u.id, INITCAP(u.first_name) as first_name, UPPER(u.last_name) as last_name, u.avatar,
        u.id_club, c.name as club_name,
        ROW_NUMBER() OVER (
          PARTITION BY LOWER(u.first_name), LOWER(u.last_name), u.birth_date ORDER BY u.last_logged DESC NULLS LAST
        ) AS rn
      FROM wodzone.users u
      LEFT JOIN wodzone.clubs c ON c.id_club = u.id_club
      LEFT JOIN wodzone.confidentialities cf ON cf.id_user = u.id
      WHERE
        COALESCE(cf.is_not_visible, false) = false
        AND id != $1
        AND (
          NOT EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv WHERE ucv.id_user = u.id)
          OR EXISTS (
            SELECT 1 FROM wodzone.user_club_visibilities ucv 
            WHERE ucv.id_user = u.id 
            AND ucv.id_club = (SELECT id_club FROM wodzone.users WHERE id = $1)
          )
        )
      )
    SELECT id, first_name, last_name, avatar, id_club, club_name
    FROM base WHERE rn = 1 ORDER BY last_name, first_name;
    `, [id_user]
  );
  return results.rows;
}

async function syncUserIdentity({ id_user }) {
  const src = await pool({ bdd: 'WODZONE' }).query(
    `SELECT birth_date::text AS birth_date, gender FROM wodzone.users WHERE id=$1;`,
    [id_user]
  );
  if (src.rows.length === 0) throw Object.assign(new Error('User non trouvé...'), { status: 409 });
  const { birth_date, gender } = src.rows[0];

  await pool().query(`
    INSERT INTO wodmatch.wm_users (id_user, birth_date, gender, created_at, updated_at)
    VALUES ($1, $2, $3, NOW(), NOW())
    ON CONFLICT (id_user) DO UPDATE
      SET birth_date = EXCLUDED.birth_date, gender = EXCLUDED.gender, updated_at = NOW()
      WHERE (wm_users.birth_date, wm_users.gender) IS DISTINCT FROM (EXCLUDED.birth_date, EXCLUDED.gender)
  ;`, [id_user, birth_date, gender]);

  return { birth_date, gender };
}

async function syncAllUsersIdentity() {
  const { rows: wm } = await pool().query(`SELECT id_user FROM wodmatch.wm_users;`);
  if (wm.length === 0) return 0;

  const { rows: src } = await pool({ bdd: 'WODZONE' }).query(
    `SELECT id, birth_date::text AS birth_date, gender FROM wodzone.users WHERE id = ANY($1::int[]);`,
    [wm.map(r => r.id_user)]
  );

  const result = await pool().query(`
    UPDATE wodmatch.wm_users w
    SET birth_date = v.birth_date::date, gender = v.gender
    FROM unnest($1::int[], $2::text[], $3::text[]) AS v(id, birth_date, gender)
    WHERE w.id_user = v.id
      AND (w.birth_date, w.gender) IS DISTINCT FROM (v.birth_date::date, v.gender)
  ;`, [src.map(r => r.id), src.map(r => r.birth_date), src.map(r => r.gender)]);
  return result.rowCount;
}

async function getAvatarFilenameById(id_user) {
  const { rows } = await pool().query(
    'SELECT avatar_filename FROM wodmatch.wm_users WHERE id_user = $1',
    [id_user]
  );
  return rows[0]?.avatar_filename ?? null;
}

async function getAvatarFilenamesByIds(ids) {
  const { rows } = await pool().query(
    'SELECT id_user, avatar_filename FROM wodmatch.wm_users WHERE id_user = ANY($1::int[])',
    [ids]
  );
  return rows;
}


async function getAthleteProfileById({ id_user, id_viewer }) {
  // 1. WODZONE : identité + mêmes règles de visibilité que verifyVisibilityAndGetEmail
  const zone = await pool({ bdd: 'WODZONE' }).query(
    `WITH viewer AS (SELECT id_club FROM wodzone.users WHERE id = $2)
      SELECT u.id, INITCAP(u.first_name) AS first_name,
       UPPER(LEFT(u.last_name, 1)) AS last_initial,
       u.avatar, u.id_club, c.name AS club_name
    FROM wodzone.users u
    LEFT JOIN wodzone.clubs c ON c.id_club = u.id_club
    LEFT JOIN wodzone.confidentialities cf ON cf.id_user = u.id
    CROSS JOIN viewer v
    WHERE u.id = $1
    AND (
      $1::int = $2::int
      OR (
        COALESCE(cf.is_not_visible, false) = false
        AND (
          u.id_club = v.id_club
          OR NOT EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv WHERE ucv.id_user = u.id)
          OR EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv
                    WHERE ucv.id_user = u.id AND ucv.id_club = v.id_club)
        )
      )
    );`,
    [id_user, id_viewer]
  );
  if (zone.rows.length === 0) throw Object.assign(new Error('Profil introuvable'), { status: 404 });

  // 2. wodmatch : profil WODMatch (caché ou bloqué => introuvable)
  const wm = await pool().query(
    `SELECT wmu.bio, wmu.gender, wmu.avatar_filename,
      DATE_PART('year', AGE(wmu.birth_date))::int AS age,
      COALESCE((SELECT json_agg(jsonb_build_object('label', fr.label, 'description', ufr.description))
        FROM wodmatch.user_fun_reps ufr
        JOIN wodmatch.fun_reps fr ON fr.id_fun_rep = ufr.id_fun_rep
        WHERE ufr.id_user = wmu.id_user), '[]'::json) AS fun_reps,
      COALESCE((SELECT json_agg(jsonb_build_object('icon', lv.icon, 'label', lv.label))
        FROM wodmatch.user_levels ulv
        JOIN wodmatch.levels lv ON lv.id_level = ulv.id_level
        WHERE ulv.id_user = wmu.id_user), '[]'::json) AS levels,
      COALESCE((SELECT json_agg(sk.label ORDER BY usk.id_skill)
        FROM wodmatch.user_skills usk
        JOIN wodmatch.skills sk ON sk.id_skill = usk.id_skill
        WHERE usk.id_user = wmu.id_user), '[]'::json) AS skills
    FROM wodmatch.wm_users wmu
    WHERE wmu.id_user = $1
    AND (
      wmu.id_user = $2
      OR (
        COALESCE(wmu.is_hidden, false) = false
        AND NOT EXISTS (
          SELECT 1 FROM wodmatch.blocked_user_contacts b
          WHERE b.id_user = $2 AND b.id_user_blocked = $1
        )
      )
    );`,
    [id_user, id_viewer]
  );
  if (wm.rows.length === 0) throw Object.assign(new Error('Profil introuvable'), { status: 404 });

  const competRanks = await pool({ bdd: 'WODZONE' }).query(
    `SELECT 
        cr.id_compet_rank, cr.id_competition, c."name" as compet_name, c."end" as compet_end, cr.id_division, d.name as division_name, 
        cr.id_user, team, cr.id_participant, cr.id_athlete, cr."rank", d.nb_competitor_by_team
      FROM wodzone.compet_ranks cr
      join wodzone.competitions c on c.id_competition = cr.id_competition
      join wodzone.divisions d on d.id_division = cr.id_division
      join wodzone.participants p on p.id_participant = cr.id_participant
      where cr.id_user=$1
      ;`,
    [id_user]
  );

  const z = zone.rows[0];
  const { avatar_filename, ...wmRest } = wm.rows[0];
  return {
    id: String(id_user),
    name: z.first_name,
    // name: z.last_initial ? `${z.first_name} ${z.last_initial}.` : z.first_name,
    avatarVersion: avatar_filename,
    first_name: z.first_name,
    club_name: z.club_name,
    competRanks: competRanks.rows,
    ...wmRest,
  };
}

async function assertCanViewAthlete({ id_user, id_viewer }) {
  if (Number(id_user) === Number(id_viewer)) return;
  
  const zone = await pool({ bdd: 'WODZONE' }).query(
    `WITH viewer AS (SELECT id_club FROM wodzone.users WHERE id = $2)
    SELECT 1 FROM wodzone.users u
    LEFT JOIN wodzone.confidentialities cf ON cf.id_user = u.id
    CROSS JOIN viewer v
    WHERE u.id = $1
      AND COALESCE(cf.is_not_visible, false) = false
      AND (
        u.id_club = v.id_club
        OR NOT EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv WHERE ucv.id_user = u.id)
        OR EXISTS (SELECT 1 FROM wodzone.user_club_visibilities ucv
                   WHERE ucv.id_user = u.id AND ucv.id_club = v.id_club)
      );`,
    [id_user, id_viewer]
  );
  const wm = await pool().query(
    `SELECT 1 FROM wodmatch.wm_users wmu
    WHERE wmu.id_user = $1
      AND COALESCE(wmu.is_hidden, false) = false
      AND NOT EXISTS (
        SELECT 1 FROM wodmatch.blocked_user_contacts b
        WHERE b.id_user = $2 AND b.id_user_blocked = $1
      );`,
    [id_user, id_viewer]
  );
  if (zone.rows.length === 0 || wm.rows.length === 0) {
    throw Object.assign(new Error('Profil introuvable'), { status: 404 });
  }
}


async function getWMProfilesByIds(ids) {
  if (!ids.length) return [];
  const { rows } = await pool().query(`
    SELECT wmu.id_user, wmu.bio, wmu.gender,
      DATE_PART('year', AGE(wmu.birth_date))::int AS age,
      COALESCE((SELECT json_agg(lv.label)
        FROM wodmatch.user_levels ulv
        JOIN wodmatch.levels lv ON lv.id_level = ulv.id_level
        WHERE ulv.id_user = wmu.id_user), '[]'::json) AS levels,
      COALESCE((SELECT json_agg(sk.label ORDER BY usk.id_skill)
        FROM wodmatch.user_skills usk
        JOIN wodmatch.skills sk ON sk.id_skill = usk.id_skill
        WHERE usk.id_user = wmu.id_user), '[]'::json) AS skills
    FROM wodmatch.wm_users wmu
    WHERE wmu.id_user = ANY($1::int[])`, [ids]);
  return rows;
}

async function getCompetitionCountsByIds(ids) {
  if (!ids.length) return [];
  const { rows } = await pool({ bdd: 'WODZONE' }).query(`
    SELECT id_user, COUNT(DISTINCT id_competition)::int AS competitions
    FROM wodzone.compet_ranks
    WHERE id_user = ANY($1::int[])
    GROUP BY id_user`, [ids]);
  return rows;
}

module.exports = {
  upsertUserBio, getWMUserById, updateSeenWelcomeUser, updateOneUserEmail, updateOneUserTelephone,
  getUserInfo, isEmailAlreadyUsed, isTelephoneAlreadyUsed, updateHideOneUserProfile,
  getAllBlockedAthletes, insertOneBlockedUser, deleteOneBlockedUser, getAllVisiblesAthleteLists,
  verifyVisibilityAndGetEmail, syncUserIdentity, syncAllUsersIdentity, getWMgender,
  getAvatarFilenameById, getAvatarFilenamesByIds, getAthleteProfileById, assertCanViewAthlete,
  getWMProfilesByIds, getCompetitionCountsByIds
  // upsertUserLevel, deleteAllUserLevels
}