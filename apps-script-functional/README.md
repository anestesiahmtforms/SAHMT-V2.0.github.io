# Apps Script FK

Standalone gateway project for `sahmt-funcional-fk`. Browser login uses the existing Google account in the FA and the same Google identity/UID in FK Firebase Auth. This Apps Script does not issue or exchange Firebase login tokens. It validates FA identity and team membership for snapshots and surveys, then writes only to FK Firestore. Survey submissions are HMAC-signed by the FK Cloudflare Worker before they reach this web app.

## Project and deployment

- Apps Script project: `FK - FUNCIONAL SAHMT` (project ID is stored in `.clasp.json`).
- Web app runs as the deploying FK owner and accepts anonymous HTTP requests only because the Worker verifies HMAC envelopes. Do not call the web app from browser code directly.
- Keep the deployed Web App URL aligned with `APPS_SCRIPT_URL` in `worker-functional-auth/wrangler.toml`.
- Save the `FK_HMAC_SECRET` Script Property to the same private value configured as the Cloudflare secret on `sahmt-functional-auth-fk`. Never put the secret in source control.

## Required access

The Apps Script owner needs only `iam.serviceAccounts.signJwt` on `fk-functional-token-signer@sahmt-funcional-fk.iam.gserviceaccount.com` to obtain a short-lived OAuth token for its narrow Firestore writer. This service-account assertion is only backend Firestore authorization; Firebase user login does not use JWT or custom tokens. Grant the FK snapshot service account `datastore.entities.create`, `datastore.entities.update` and `datastore.entities.get` on FK. The administrative lookup reads one FK profile document after checking the administrator and the selected member’s active Equipe affiliation against FA using the administrator’s FA ID token. Functional profile sources such as professional registration, performance, and biosafety stay `PREPARING` until their migration is defined. The consolidation uses `fk-performance-reader` to read the five published summary collections, their runtime/reference metadata, scoring evidence, and the active institutional roster in FA. The Apps Script owner signs assertions on that read-only account in FK. The existing FK snapshot service account writes the consolidated totals.

Ranking consolidation runs only on authorized demand. Each authorized request checks committed source changes. Concurrent calls can share a snapshot created after they started. After a day without publication, the next eligible request rebuilds the snapshot. No clock initiates a read. It uses the same validated point sources for effective members, residents, and substitutes. The ranking combines each group's consolidated scores with mandatory activities from FF and the contribution grades recorded in FK.

The manifest scopes are used for external requests, FK Firestore writes, and short-lived JWT signing. This gateway does not create Google service-account keys.

## Sync and deploy

From this directory, authenticate `clasp` as the FK owner, then run `clasp push`. In Apps Script, update the existing Web App deployment so the published URL remains the one configured in the Worker. Confirm it runs as the FK owner and retains the HMAC Script Property.

## Avaliação Funcional

Configure o documento privado `functionalEvaluationConfig/managers` no Firestore do FK com `schemaVersion: 1`, os três UIDs dos gestores em `managerUids`, o UID ativo de `wx2064@gmail.com` em `coordinatorUid` e `individualManagerEvaluationsRetired: true`. As avaliações dos gestores são feitas no questionário administrativo e operacional. As rodadas publicadas organizam a autoavaliação dos efetivos, e as médias das avaliações anteriores continuam disponíveis no histórico.

Atualize primeiro a implantação existente do Apps Script e o Worker de autenticação FK. Em seguida, publique as versões FA e FB pelo fluxo de Pages. A variável de repositório `VITE_FK_EVALUATION_ENABLED` permite suspender a interface. O código usa a conta de serviço do FK com as permissões de leitura, criação e atualização já utilizadas pelo módulo.

## Vigência da Central

Na implantação de produção da FK, a data padrão desta versão é 2026-12-12T19:25:00.000Z. O campo privado centralScoringFrom em FK_DEPLOYMENT_CONFIG prevalece sobre essa data. Use false para suspender ou um horário ISO UTC com milissegundos para redefinir a vigência. Excluir o campo restaura o padrão da versão. As demais implantações continuam sem data padrão. A próxima consulta autorizada revalida a configuração. A FK não inicia verificações por relógio.
