# Messagerie WODMatch

## 1. Principe

Une conversation correspond à un couple **team + athlète**. Ses participants sont l'athlète et tous les membres de la team (`wodmatch.team_members`).

La compétition n'est pas stockée : elle se retrouve via `teams.id_competition`.

## 2. Workflow

1. **Match** : la conversation est créée, là où `notifyMatch` est appelé.
2. **Envoi** : l'app appelle `POST /conversations/:id/messages`.
3. **Vérification** : le serveur contrôle que l'expéditeur est participant.
4. **Enregistrement** : le message est inséré dans Postgres.
5. **Diffusion** : WebSocket pour ceux qui ont la conversation ouverte, push pour les autres.
6. **Lecture** : l'app appelle `PUT /conversations/:id/read`.

## 3. Faut-il chiffrer ?

Pas de chiffrement de bout en bout au départ : la gestion des clés (changement de téléphone, plusieurs appareils, nouveaux membres) est lourde, et la modération des messages signalés devient bien plus difficile.

À mettre en place :

- HTTPS et WSS pour le transport.
- Chiffrement du disque et des sauvegardes chez l'hébergeur (à vérifier).
- Contrôle d'accès à chaque lecture, envoi et abonnement socket.
- Aucun contenu de message dans les logs.
- Signalement et blocage, attendus par les stores pour les contenus entre utilisateurs.
- Suppression des messages avec le compte (RGPD).

### Détails : HTTPS et WSS

Le chiffrement « pour le transport » protège les données **pendant le trajet** entre l'app et le serveur : quelqu'un sur le même Wi-Fi ne peut ni les lire ni les modifier. WSS est la version chiffrée de WebSocket (`ws://`), comme HTTPS pour HTTP.

| Canal | Protocole | Ce qui passe dedans |
|---|---|---|
| API REST | HTTPS | historique, envoi des messages, marquer comme lu |
| Temps réel | WSS | les nouveaux messages poussés par le serveur |
| Push | HTTPS | serveur vers Expo, puis Expo vers Apple ou Google |

Les messages restent **en clair dans la base** : le serveur les reçoit et les enregistre tels quels. C'est la différence avec le chiffrement de bout en bout.

#### Côté serveur

Le plus courant est de laisser un reverse proxy gérer le certificat, Node restant en HTTP derrière lui. Avec Nginx, dans le bloc `server` en 443 :

```nginx
location /socket.io/ {
  proxy_pass http://127.0.0.1:3000;   # adapter le port
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
}
```

Le certificat peut être gratuit avec Let's Encrypt. Si l'hébergeur fournit déjà le HTTPS (Render, Railway ou Heroku par exemple), WSS fonctionne en général sans configuration.

#### Côté app

Il suffit d'utiliser l'URL en `https://` :

```ts
const socket = io('https://api.ton-domaine.com', { auth: { token } });
```

Une URL `http://` en local convient pour le développement, pas en production.

## 4. WebSocket et push

La base de données est la référence. Le socket sert au direct, le push sert à prévenir.

### WebSocket (Socket.IO par exemple)

- Authentifier la connexion avec le même jeton que l'API.
- Une « room » par conversation, rejointe seulement après le contrôle d'accès.
- Retirer de la room un membre qui quitte la team.
- À la reconnexion, recharger les messages manqués par l'API.
- Avec plusieurs instances du serveur, prévoir un adaptateur (Redis par exemple).

### Push (Expo)

- Réutiliser `sendPush`, vers tous les participants sauf l'expéditeur.
- Ne pas envoyer si le destinataire a la conversation ouverte.
- Découper les envois par lots de 100 messages maximum.
- Ajouter `data: { type: 'message', id_conversation }` pour ouvrir le bon écran.
- Décider si le texte du message apparaît dans la notification (visible sur l'écran verrouillé).

## 5. Tables

| Table | Une ligne par | Rôle |
|---|---|---|
| `conversations` | team + athlète | la discussion |
| `messages` | message envoyé | le contenu |
| `conversation_reads` | discussion + personne | le dernier message lu |

```sql
CREATE TABLE wodmatch.conversations (
  id_conversation serial PRIMARY KEY,
  id_team int NOT NULL REFERENCES wodmatch.teams(id_team) ON DELETE CASCADE,
  id_user int NOT NULL REFERENCES wodmatch.wm_users(id_user) ON DELETE CASCADE, -- l'athlète
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id_team, id_user)
);

CREATE INDEX ON wodmatch.conversations (id_user);

CREATE TABLE wodmatch.messages (
  id_message bigserial PRIMARY KEY,
  id_conversation int NOT NULL REFERENCES wodmatch.conversations(id_conversation) ON DELETE CASCADE,
  id_sender int NOT NULL REFERENCES wodmatch.wm_users(id_user) ON DELETE CASCADE,
  client_id uuid NOT NULL, -- généré par l'app, évite les doublons en cas de renvoi
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id_conversation, id_sender, client_id)
);

CREATE INDEX ON wodmatch.messages (id_conversation, id_message DESC);

CREATE TABLE wodmatch.conversation_reads (
  id_conversation int NOT NULL REFERENCES wodmatch.conversations(id_conversation) ON DELETE CASCADE,
  id_user int NOT NULL REFERENCES wodmatch.wm_users(id_user) ON DELETE CASCADE,
  last_read_id bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (id_conversation, id_user)
);
```

Si les tables ont été créées avec `athlete_last_read_id` et `captain_last_read_id` :

```sql
ALTER TABLE wodmatch.conversations
  DROP COLUMN athlete_last_read_id,
  DROP COLUMN captain_last_read_id;
```

puis créer `conversation_reads`.

## 6. Requêtes utiles

### Créer la conversation au match

```sql
INSERT INTO wodmatch.conversations (id_team, id_user)
VALUES ($1, $2)
ON CONFLICT (id_team, id_user) DO NOTHING;
```

### Contrôle d'accès (`$1` = conversation, `$2` = utilisateur)

```sql
SELECT 1
FROM wodmatch.conversations c
WHERE c.id_conversation = $1
  AND (
    c.id_user = $2
    OR EXISTS (SELECT 1 FROM wodmatch.team_members tm
               WHERE tm.id_team = c.id_team AND tm.id_user = $2)
  );
```

### Historique paginé (`$2` = plus ancien id déjà chargé, ou NULL)

```sql
SELECT id_message, id_sender, content, created_at
FROM wodmatch.messages
WHERE id_conversation = $1
  AND ($2::bigint IS NULL OR id_message < $2)
ORDER BY id_message DESC
LIMIT 30;
```

### Dernier message par conversation d'une team

```sql
SELECT c.id_conversation, c.id_user, m.content AS "lastMessage"
FROM wodmatch.conversations c
LEFT JOIN LATERAL (
  SELECT content FROM wodmatch.messages
  WHERE id_conversation = c.id_conversation
  ORDER BY id_message DESC
  LIMIT 1
) m ON true
WHERE c.id_team = $1;
```

### Marquer comme lu

```sql
INSERT INTO wodmatch.conversation_reads (id_conversation, id_user, last_read_id)
VALUES ($1, $2, $3)
ON CONFLICT (id_conversation, id_user) DO UPDATE
  SET last_read_id = GREATEST(conversation_reads.last_read_id, EXCLUDED.last_read_id);
```

### Nombre de non-lus

```sql
SELECT COUNT(*)::int AS unread
FROM wodmatch.messages m
WHERE m.id_conversation = $1
  AND m.id_sender <> $2
  AND m.id_message > COALESCE((
    SELECT last_read_id FROM wodmatch.conversation_reads
    WHERE id_conversation = $1 AND id_user = $2
  ), 0);
```

## 7. Point à décider

Une fois intégré dans `team_members`, l'athlète verra aussi les conversations avec les autres candidats. Pour l'éviter, réserver ces conversations au capitaine après l'intégration, ou les archiver quand la place est pourvue.

À savoir aussi : un nouveau membre voit tout l'historique, et un membre qui quitte la team perd l'accès.

## 8. Reste à faire

- [ ] Modèle et contrôleur
- [ ] `GET /conversations` (dernier message et non-lus)
- [ ] `GET /conversations/:id/messages`
- [ ] `POST /conversations/:id/messages` et push
- [ ] `PUT /conversations/:id/read`
- [ ] WebSocket
- [ ] Écran de chat (avec le prénom de l'expéditeur sur chaque message)
- [ ] Signalement et blocage