# WodMatch : workflow Likes → Match → Intégration

> Statut du document : **workflow validé**, implémentation à venir.
> Dernière mise à jour : 7 novembre 2026

## 1. Objectif

Permettre à une team (« je recrute ») et à un athlète (« je cherche une team ») de se trouver, d'échanger, puis de conclure l'intégration de l'athlète dans la team, **sans que je puisse observer l'inscription réelle** (elle peut se faire sur une plateforme externe).

Principe clé : puisque l'inscription externe n'est pas visible, c'est **l'acceptation de l'athlète** qui sert de signal d'engagement et qui déclenche le verrouillage de ses autres matchs.

---

## 2. Les étapes

| # | Étape | Qui agit | Effet |
|---|-------|----------|-------|
| 1 | **Like** | Athlète ou team | Un like est envoyé. Visible dans « likes à traiter » chez l'autre partie. |
| 2 | **Match** | Réciproque | Le like en retour crée le match. Le chat s'ouvre. Rien n'est verrouillé. |
| 3 | **Proposition** | La team | La team clique sur « Intégrer ». L'athlète est notifié. Ses autres matchs passent **en attente**. |
| 4 | **Confirmation** | L'athlète | L'athlète accepte. Le slot est rempli, ses autres matchs sont fermés. |

### Détail de l'étape 1 : traiter un like (côté team)

La team voit le profil du candidat et le point à vérifier (ex. « Rep à valider : ring muscle-up »), puis choisit :

- **Rep validée** : like en retour, donc match.
- **No rep** : refus du like.

Il n'y a pas d'état « rep » distinct dans le pipeline : ces deux boutons remplacent simplement « Liker / Passer ».

---

## 3. Statuts de `wodmatch.matches.status`

```
matched ──► proposed ──► confirmed
   ▲            │
   │            ├──► declined   (athlète refuse)
   │            ├──► expired    (48 h sans réponse)
   │            └──► (annulée par la team)
   │
   └── retour à « matched » pour les matchs on_hold
```

| Statut | Signification |
|--------|---------------|
| `matched` | Match réciproque, chat ouvert, aucune réservation. |
| `proposed` | La team a proposé la place, en attente de la réponse de l'athlète. |
| `on_hold` | Autre match du même athlète sur la même compétition, mis en pause pendant qu'une proposition est en cours. |
| `confirmed` | L'athlète a accepté, il occupe le slot. |
| `declined` | L'athlète a refusé la proposition. |
| `expired` | La proposition a dépassé 48 h sans réponse. |
| `withdrawn` | L'athlète s'est retiré après confirmation. |
| `closed` | Match fermé car l'athlète a rejoint une autre team. |

> ⚠️ À faire : comparer avec les valeurs actuelles de `matches.status` et du type TypeScript `PipelineStep` pour ne rien casser.

---

## 4. Règles de transition

### Quand la team propose (`matched` → `proposed`)

Dans **une seule transaction** :

1. Le match passe en `proposed` et `proposed_at = now()`.
2. Tous les **autres matchs** de l'athlète sur la **même compétition** passent de `matched` à `on_hold`.
3. L'athlète est notifié.

### L'athlète accepte (`proposed` → `confirmed`)

1. Le slot est rempli (`team_slots.filled_by`).
2. Les matchs `on_hold` de l'athlète sur cette compétition passent en `closed` (`closed_reason = 'joined_other_team'`).
3. Les teams concernées sont notifiées.

### L'athlète refuse, ou la proposition expire (`proposed` → `declined` / `expired`)

1. Le match passe en `declined` ou `expired`.
2. Les matchs `on_hold` repassent en `matched`. **Rien n'est perdu.**
3. Le slot redevient ouvert.

### La team annule sa proposition

Même effet qu'un refus : retour à `matched` pour les matchs `on_hold`.

### L'athlète se retire après confirmation (`confirmed` → `withdrawn`)

1. Le slot se rouvre.
2. Ses autres matchs restent `closed` (choix de simplicité : les rouvrir complique pour peu de gain).

### Expiration

Une proposition `proposed` depuis plus de **48 h** passe en `expired`. Un job planifié (cron ou tâche répétée) vérifie `proposed_at`.

---

## 5. Garde-fous

### Une seule proposition active par athlète et par compétition

Contrainte au niveau base, pour éviter que deux teams proposent en même temps :

```sql
CREATE UNIQUE INDEX one_active_proposal_per_user_competition
ON wodmatch.matches (id_user, id_competition)
WHERE status IN ('proposed', 'confirmed');
```

La seconde team reçoit une erreur PostgreSQL `23505`. Le service la traduit en message « Athlète indisponible pour le moment ».

### Une seule proposition en attente par slot

La team ne peut pas proposer la même place à plusieurs personnes en parallèle.

### Avertissement côté team

Au moment de proposer : « Camille a aussi 2 autres matchs sur cette compétition ». Informatif, ne bloque pas.

### Ce que voient les autres teams

Sur un match `on_hold`, le chat reste lisible, mais le bouton « Intégrer » est grisé avec le message **« Cet athlète a une proposition en cours »**. L'autre team n'est jamais nommée.

---

## 6. Migration SQL

```sql
ALTER TABLE wodmatch.matches
  ADD COLUMN proposed_at timestamptz,
  ADD COLUMN closed_reason text;

CREATE UNIQUE INDEX one_active_proposal_per_user_competition
ON wodmatch.matches (id_user, id_competition)
WHERE status IN ('proposed', 'confirmed');
```

---

## 7. Backend : découpage prévu

Convention du projet : **controller** → **service** (si plusieurs appels) → **model** (une seule requête SQL par fonction).

| Action | Service | Models utilisés (un SQL chacun) |
|--------|---------|----------------------------------|
| Proposer | `proposeMatchService` | `setMatchProposed`, `holdOtherMatches` |
| Accepter | `acceptProposalService` | `setMatchConfirmed`, `fillTeamSlot`, `closeHeldMatches` |
| Refuser | `declineProposalService` | `setMatchDeclined`, `releaseHeldMatches` |
| Annuler (team) | `cancelProposalService` | `setMatchMatched`, `releaseHeldMatches` |
| Se retirer | `withdrawService` | `setMatchWithdrawn`, `freeTeamSlot` |
| Expirer | `expireProposalsService` | `getExpiredProposals`, puis comme « refuser » |

Les services qui modifient plusieurs tables s'exécutent dans **une transaction**.

---

## 8. Écran de détail (app)

Route : `src/app/(app)/hub/[id_competition].tsx`. Bouton retour avec repli : `router.canGoBack() ? router.back() : router.replace('/likeMatch')`.

### Côté team (« je recrute »)

- **En-tête** : card de la team avec la jauge des slots et la phrase « Il te manque 1 athlète F ».
- **Candidats** : likes à traiter, avec « Rep validée » / « No rep ». Un tap ouvre le profil complet (plus tard).
- **Matchs** : chat et bouton « Intégrer ».
- **Propositions envoyées** : « En attente de Camille · expire dans 36 h », avec action pour annuler.

### Côté athlète (« je cherche »)

- Card « Team X te propose une place » avec **Accepter** / **Refuser**.

Une personne n'apparaît que dans **une seule section à la fois**, selon son statut. Après chaque action, la mutation invalide `['likesHub']`.

---

## 9. Notifications

| Événement | Destinataire |
|-----------|--------------|
| Nouveau like | L'autre partie |
| Nouveau match | Les deux parties |
| Proposition reçue | L'athlète |
| Proposition acceptée / refusée / expirée | La team |
| Athlète parti vers une autre team | Les teams dont le match est `closed` |
| Athlète retiré | La team |

---

## 10. Reste à faire / décisions reportées

- [ ] Vérifier les valeurs actuelles de `matches.status` et `PipelineStep`.
- [ ] **Limite de likes** par athlète et par compétition (ex. 5 en attente). Gardé en tête, à intégrer après le workflow.
- [ ] **Inscriptions** : gestion des compétitions externes (scrapées) et des inscriptions sur ma plateforme. À traiter dans un second temps.
- [ ] Profil détaillé au clic sur une card candidat.
- [ ] Job d'expiration des propositions (48 h).
- [ ] Décider si la durée d'expiration doit être configurable.