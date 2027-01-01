# WodMatch : workflow Likes → Match → Intégration

> Statut du document : **workflow validé**, implémentation en cours.
> Dernière mise à jour : 30 décembre 2026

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
matched ──► proposed ──► confirmed ──┬──► withdrawn  (l'athlète se retire)
   ▲            │                    └──► removed    (la team retire l'athlète)
   │            ├──► declined   (athlète refuse)
   │            ├──► expired    (48 h sans réponse)
   │            └──► (annulée par la team : retour à « matched »)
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
| `removed` | La team a retiré l'athlète après confirmation. |
| `closed` | Match fermé car l'athlète a rejoint une autre team. |

---

## 4. Règles de transition

### Quand la team propose (`matched` → `proposed`)

Dans **une seule transaction** :

1. Le match passe en `proposed` et `proposed_at = now()`.
2. Tous les **autres matchs** de l'athlète sur la **même compétition** passent de `matched` à `on_hold`.
3. L'athlète est notifié.

### L'athlète accepte (`proposed` → `confirmed`)

Dans **une seule transaction** :

1. Le slot est rempli (`team_slots.filled_by`).
2. L'athlète est ajouté dans `team_members`.
3. Les matchs `on_hold` de l'athlète sur cette compétition passent en `closed` (`closed_reason = 'joined_other_team'`).
4. S'il ne reste aucun slot libre, la team passe en « complète » (`teams.status`).
5. Les teams concernées sont notifiées.

### L'athlète refuse, ou la proposition expire (`proposed` → `declined` / `expired`)

1. Le match passe en `declined` ou `expired`.
2. Les matchs `on_hold` repassent en `matched`. **Rien n'est perdu.**
3. Le slot redevient ouvert.

### La team annule sa proposition

Même effet qu'un refus : retour à `matched` pour les matchs `on_hold`.

### L'athlète se retire après confirmation (`confirmed` → `withdrawn`)

1. Le slot se rouvre et l'athlète est supprimé de `team_members`.
2. La team repasse en `open`.
3. Ses autres matchs restent `closed` (choix de simplicité : les rouvrir complique pour peu de gain).

### La team retire l'athlète après confirmation (`confirmed` → `removed`)

Possible uniquement **avant le début de la compétition**. Dans **une seule transaction** :

1. Le match passe en `removed`.
2. Le slot se rouvre et l'athlète est supprimé de `team_members`.
3. La team repasse en `open`.
4. Les matchs de l'athlète sur cette compétition avec `closed_reason = 'joined_other_team'` repassent en `matched`, et `closed_reason` est vidé. La décision ne vient pas de lui, il ne doit pas tout perdre.
5. L'athlète est notifié.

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

Sur un match `on_hold`, le chat reste lisible, mais le bouton « Intégrer » est grisé ou masqué, avec le message **« Cet athlète a une proposition en cours »**. L'autre team n'est jamais nommée.

### Team complète

- Plus de swipe, de proposition ni de « Rep validée » / « No rep ».
- Le backend refuse aussi un like en retour s'il ne reste aucun slot libre (erreur 409 « Team complète »).
- La team reste visible dans le hub : la requête des teams du capitaine doit inclure les teams complètes.

### Retrait d'un athlète

Action discrète (« Retirer de la team »), avec une confirmation : « La place sera libérée et Camille sera prévenu(e). »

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

Si `matches.status` a une contrainte `CHECK` ou un type enum, y ajouter `removed`.

---

## 7. Backend : découpage prévu

Convention du projet : **controller** → **service** (si plusieurs appels) → **model** (une seule requête SQL par fonction).

| Action | Service | Models utilisés (un SQL chacun) |
|--------|---------|----------------------------------|
| Proposer | `proposeMatchService` | `setMatchProposed`, `holdOtherMatches` |
| Accepter | `acceptProposalService` | `setMatchConfirmed`, `fillTeamSlot`, `addTeamMember`, `closeHeldMatches`, `setTeamStatus` |
| Refuser | `declineProposalService` | `setMatchDeclined`, `releaseHeldMatches` |
| Annuler (team) | `cancelProposalService` | `setMatchMatched`, `releaseHeldMatches` |
| Se retirer | `withdrawService` | `setMatchWithdrawn`, `freeTeamSlot`, `removeTeamMember`, `setTeamStatus` |
| Retirer (team) | `removeMemberService` | `setMatchRemoved`, `freeTeamSlot`, `removeTeamMember`, `setTeamStatus`, `reopenClosedMatches` |
| Expirer | `expireProposalsService` | `getExpiredProposals`, puis comme « refuser » |

Les services qui modifient plusieurs tables s'exécutent dans **une transaction**.

---

## 8. Écran de détail (app)

Route : `src/app/(app)/hub/[id_competition].tsx`. Bouton retour avec repli : `router.canGoBack() ? router.back() : router.replace('/likeMatch')`.

### Côté team (« je recrute »)

- **En-tête** : nom de la team, division et jauge des slots. La jauge est masquée quand la team est complète.
- **Candidats** : likes à traiter, masqués quand la team est complète. Un tap ouvre le profil.
- **Matchs** : chat et bouton « Intégrer ».
- **Propositions envoyées** : « Invitation en attente expire dans 36 h », avec action pour annuler.
- **Ma team** : les membres, capitaine compris. Un tap ouvre le profil d'un coéquipier.

### Profil athlète

- « Rep validée » / « No rep » uniquement si le like de l'athlète attend une réponse et que la team n'est pas complète.

### Côté athlète (« je cherche »)

- Card « Team X te propose une place » avec **Accepter** / **Refuser**.

Après chaque action, la mutation invalide `['likesHub']`.

---

## 9. Notifications

| Événement | Destinataire |
|-----------|--------------|
| Nouveau like | L'autre partie |
| Nouveau match | Les deux parties |
| Proposition reçue | L'athlète |
| Proposition acceptée / refusée / expirée | La team |
| Athlète parti vers une autre team | Les teams dont le match est `closed` |
| Athlète qui se retire (`withdrawn`) | La team |
| Athlète retiré par la team (`removed`) | L'athlète |

---

## 10. Reste à faire / décisions reportées

- [ ] Vérifier les valeurs actuelles de `matches.status`, `teams.status` et `PipelineStep`.
- [ ] Brancher **Accepter** / **Refuser** côté athlète.
- [ ] Implémenter le retrait par la team (`removed`).
- [ ] **Limite de likes** par athlète et par compétition (ex. 5 en attente). Gardé en tête, à intégrer après le workflow.
- [ ] **Inscriptions** : gestion des compétitions externes (scrapées) et des inscriptions sur ma plateforme. À traiter dans un second temps.
- [x] Profil détaillé au clic sur une card candidat.
- [ ] Job d'expiration des propositions (48 h).
- [ ] Décider si la durée d'expiration doit être configurable.