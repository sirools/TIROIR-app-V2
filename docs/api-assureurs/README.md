# API assureurs de Tiroir — guide de démarrage

Ce guide s'adresse aux équipes techniques des assureurs partenaires. La
référence complète est [`openapi.yaml`](openapi.yaml) (OpenAPI 3.1).

## Le principe

Vos assurés tiennent l'inventaire de leurs biens dans Tiroir (photos,
valeurs, factures). Depuis leur compte, ceux qui le souhaitent partagent
tout ou partie de cet inventaire avec vous, collection par collection.
L'API vous permet alors :

- de lister les assurés qui partagent leur inventaire avec vous ;
- de lire les objets partagés ;
- de créer, le jour d'un sinistre, un **rapport de sinistre** à partir de
  ces objets, en JSON et en PDF.

L'API ne modifie jamais l'inventaire. **Les valeurs estimées sont un ordre
de grandeur, pas une expertise** : la mention accompagne chaque réponse et
figure sur chaque PDF.

## Ce que l'assuré contrôle

- Rien ne vous parvient sans son accord explicite, donné dans son compte.
- Il peut retirer son accord à tout moment, avec effet immédiat : vos
  requêtes suivantes reçoivent `403 consent_revoked`, y compris pour les
  rapports déjà créés.
- Chacun de vos accès (liste, lecture, création de rapport) apparaît dans
  son journal, dans son compte. La création d'un rapport lui est notifiée
  par e-mail.

## Démarrer

1. Tiroir vous transmet une clé d'API par un canal sûr. Elle ne vous est
   communiquée qu'une fois ; Tiroir n'en conserve que l'empreinte.
2. Envoyez-la dans chaque requête :

   ```
   Authorization: Bearer tir_live_ab12cd34_…
   ```

3. Une clé `tir_test_…` donne accès à des comptes de démonstration aux
   données fictives, pour vos essais d'intégration.

```bash
curl -H "Authorization: Bearer $TIROIR_KEY" https://tiroir.app/api/insurers/v1/policyholders
```

## Règles utiles

| Sujet | Règle |
|---|---|
| Pagination | `limit` (1 à 100, 50 par défaut) et `cursor` (`next_cursor` de la page précédente) |
| Limite de requêtes | 60 par minute et par clé, par défaut ; au-delà `429` avec `Retry-After` |
| Photos et pièces jointes | URL signées valables 15 minutes (`expires_at`) |
| Montants | dans la devise de l'objet (code ISO 4217), totaux par devise, jamais convertis |
| Rapport de sinistre | copie figée des objets au moment de la création ; `Idempotency-Key` pour rejouer sans doublon |
| Erreurs | `{ "error": { "code", "message" } }` ; un assuré qui ne partage pas avec vous répond `404`, comme un identifiant inconnu |

## Contact

Pour obtenir une clé ou signaler un problème : la page
[tiroir.app/assureurs](https://tiroir.app/assureurs).
