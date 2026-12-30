# Guide de publication d'une Release — myAllChannel

Ce guide explique comment publier une nouvelle version téléchargeable de **myAllChannel** sur GitHub en quelques minutes, une fois que tes fonctionnalités sont finalisées.

---

## Option 1 — Publication manuelle rapide (la plus simple)

1. **Pousse ton projet sur GitHub** (si ce n'est pas encore fait) :
   ```powershell
   git add .
   git commit -m "Préparation version 0.1.0 de myAllChannel"
   git remote add origin https://github.com/Konvelbo/myAllChannel.git
   git push -u origin main
   ```
2. **Génère l'exécutable Windows localement :**
   ```powershell
   npm run tauri:build
   ```
   Les fichiers générés se trouvent dans :
   * `src-tauri/target/release/bundle/nsis/myAllChannel_0.1.0_x64-setup.exe` *(installeur Windows recommandé)*
   * `src-tauri/target/release/bundle/msi/myAllChannel_0.1.0_x64_en-US.msi` *(installeur MSI)*
3. **Crée la Release sur GitHub :**
   * Sur ton dépôt GitHub, clique sur **Releases** (colonne de droite) → **Draft a new release**.
   * **Tag :** `v0.1.0` · **Title :** `myAllChannel v0.1.0`.
   * Glisse-dépose `myAllChannel_0.1.0_x64-setup.exe` (et optionnellement le `.msi`) dans la zone **Attach binaries**.
   * Clique sur **Publish release** : les liens de téléchargement en 1 clic dans `README.md` s'activent automatiquement !

---

## Option 2 — Publication automatique via GitHub Actions (recommandée pour les mises à jour)

Le workflow `.github/workflows/release.yml` est déjà configuré avec la signature des mises à jour automatiques :

1. Les secrets GitHub Actions requis (`VITE_CONVEX_URL` et `TAURI_SIGNING_PRIVATE_KEY`) sont déjà configurés sur le dépôt.
2. Pour publier une nouvelle version (ex. `0.2.0`), mets à jour `"version"` dans `package.json` et `src-tauri/tauri.conf.json`, puis pousse un tag :
   ```powershell
   git tag v0.2.0
   git push origin v0.2.0
   ```
3. GitHub Actions compile l'installeur Windows signé, génère `latest.json` et prépare la Release : dès qu'elle est publiée, tous les utilisateurs déjà équipés de **myAllChannel** reçoivent automatiquement une notification dans la cloche en haut de l'application pour se mettre à jour en 1 clic !

---

## Publier un communiqué / une annonce en temps réel dans l'application

Pour envoyer un communiqué, annoncer une nouveauté ou informer tous les utilisateurs (sans même publier une nouvelle version), exécute depuis le dossier du projet :

```powershell
npx convex run --prod announcements:publish '{"title":"Nouveauté sur myAllChannel","body":"Ton message ici.","kind":"announcement"}'
```

Valeurs possibles pour `kind` : `"announcement"` (*Communiqué*), `"feature"` (*Nouveauté*), `"update"` (*Mise à jour*). Tu peux aussi ajouter optionnellement `"actionLabel"` et `"actionUrl"` (lien `https://`).
