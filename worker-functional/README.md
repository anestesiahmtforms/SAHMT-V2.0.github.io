# FK Funcional Worker

This Worker belongs to `sahmt-funcional-fk`. It accepts only same-UID custom-token sessions created by the FA-to-FK bridge.

## Institutional surveys

Climate, stress/fatigue, and epidemiological submissions use the dedicated `sahmt-functional-auth-fk` Worker and the standalone FK Apps Script. The script validates the FA identity and EQUIPE/admin role, then performs create-only Firestore commits in FK. This uses the previously granted Apps Script write permissions and requires no service-account reader for another project. The client reads only its own participation status under `firestore.fk.rules`.

Keep FA's `VITE_FK_INSTITUTIONAL_SURVEYS_ENABLED` disabled until the updated Apps Script and auth Worker are deployed and the FK Firestore create-only permissions are confirmed.

## SAHMT performance

The FK Worker schedules one consolidation every day at 02:00 Brasília time (05:00 UTC). The FK Apps Script reads the published performance summaries, scoring evidence, and runtime/reference metadata in FB, FC, FE, FG and FJ, plus the active institutional roster in FA. It writes private documents to `functionalPerformance/{uid}`. The percentage uses the highest combined total in each group (effective members, residents, or substitutes) and is rounded and bounded to 0–100. If the highest total in a group is zero or negative, its percentages are 0. An administrator can also request a refresh from the ranking. A source that has not confirmed its scores prevents the consolidation from publishing a new snapshot.
