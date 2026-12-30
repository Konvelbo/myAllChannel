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

## Option 2 — Publication automatique via GitHub Actions

Le workflow `.github/workflows/release.yml` est déjà prêt dans le dépôt :

1. Dans ton dépôt GitHub → **Settings → Secrets and variables → Actions → New repository secret**, ajoute :
   * `VITE_CONVEX_URL` = `https://<votre-deploiement>.convex.cloud` (visible dans ton `.env.local` ou sur le tableau de bord Convex)
2. Dès que tu es prêt à publier une version (ex. `0.1.0`), mets à jour la version dans `package.json` et `src-tauri/tauri.conf.json`, puis pousse un tag :
   ```powershell
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. GitHub Actions compile automatiquement l'installeur Windows et crée un brouillon de Release prêt à publier dans l'onglet **Releases**.
