# Mise en ligne de WiFacture : ce qu'il reste à configurer

Le code est prêt. Ces réglages se font dans vos comptes (Supabase, Vercel, Wave, Resend, Cloudflare) parce qu'ils demandent vos clés secrètes. Faites-les **dans l'ordre**.

Aucune clé secrète ne doit être écrite dans le code ou envoyée par message. Elles se collent uniquement dans les tableaux de bord ci-dessous.

---

## 1. Base de données (5 min)

1. Supabase › SQL Editor › nouvel onglet vide.
2. Collez **tout** le fichier `supabase_schema.sql`, puis cliquez sur **Run**.
3. Résultat attendu : `WiFacture multi-entreprises OK`.

Le script peut être relancé sans risque. Il ajoute les paiements, les relances et la protection contre les essais multiples. Il passe aussi votre propre espace en Entreprise, sans date de fin.

## 2. Adresse du site dans Supabase (2 min)

Supabase › Authentication › URL Configuration :

- **Site URL** : `https://wi-facture.vercel.app`, ou votre domaine si vous en ajoutez un.
- **Redirect URLs** : `https://wi-facture.vercel.app/dashboard` et `https://wi-facture.vercel.app/reset-password`.

## 3. Emails professionnels (30 min)

Sans cette étape, les emails partent de l'expéditeur de test de Supabase. Celui-ci est limité à quelques emails par heure et arrive souvent dans les spams.

1. Créez un compte sur **resend.com**. Ajoutez votre domaine (par exemple `wifacture.com`) et copiez les enregistrements DNS qu'il affiche chez votre registrar. Attendez que le domaine soit « Verified ».
2. Dans Resend, créez une clé API : **API Keys › Create**.
3. Supabase › Authentication › Emails › **SMTP Settings** › Enable custom SMTP :
   - Host `smtp.resend.com`, port `465`, utilisateur `resend`, mot de passe = la clé API Resend
   - Sender email `bonjour@votre-domaine.com`, sender name `WiFacture`
4. Supabase › Authentication › Emails › **Templates** : collez les modèles du dossier `supabase/templates/` :
   - « Confirm signup » ← `confirmation.html` (sujet : *Confirmez votre compte WiFacture*)
   - « Reset password » ← `recovery.html` (sujet : *Choisissez un nouveau mot de passe WiFacture*)
   - « Change email address » ← `email-change.html`
5. Supabase › Authentication › Sign In / Providers › Email :
   - **Confirm email** : activé (chaque inscrit doit cliquer sur le lien reçu).
   - Longueur minimale du mot de passe : **8**.

## 4. Variables d'environnement sur Vercel (10 min)

Vercel › projet `wi-facture` › Settings › Environment Variables (environnement **Production**) :

| Variable | Où la trouver |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://wi-facture.vercel.app` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase › Project Settings › API Keys › clé **secret / service_role** |
| `RESEND_API_KEY` | la clé Resend de l'étape 3 |
| `EMAIL_FROM` | `WiFacture <facturation@votre-domaine.com>` |
| `SUPPORT_EMAIL` | votre adresse : elle reçoit chaque nouvelle demande de la page Support |
| `CRON_SECRET` | une suite aléatoire d'au moins 32 caractères (générateur de mots de passe) |
| `WAVE_API_KEY`, `WAVE_WEBHOOK_SECRET` | étape 5 |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | étape 6 |

Après chaque ajout, faites **Deployments › Redeploy**.

## 5. Paiement Wave (dès que vous avez le compte Wave Business)

1. Dans le portail **Wave Business › Développeurs**, créez une clé API avec l'autorisation **Checkout API**. Copiez-la dans `WAVE_API_KEY`.
   - Si vous cochez « signer les requêtes », copiez aussi le secret de signature dans `WAVE_SIGNING_SECRET`. Il n'est affiché qu'une fois.
2. Créez un **webhook** :
   - URL : `https://wi-facture.vercel.app/api/billing/wave/webhook`
   - Événements : `checkout.session.completed` et `checkout.session.payment_failed`
   - Sécurité : **Signing secret**. Copiez le secret (`wave_sn_WHS_…`) dans `WAVE_WEBHOOK_SECRET`.
3. Redéployez. Dans Paramètres › Abonnement, les boutons deviennent « Choisir Pro · 50 000 FCFA » et ouvrent Wave.
4. **Test réel** : payez un forfait Pro mensuel (5 000 F) avec un compte de test. Le forfait doit s'activer seul en quelques secondes. Le paiement doit apparaître dans Administration › Paiements.

Tant que Wave n'est pas configuré, les boutons ouvrent WhatsApp, comme aujourd'hui. Vous activez alors le forfait dans Administration › Gérer l'abonnement › « Encaisser et activer ».

**Orange Money** : le code est prêt à l'accueillir (même circuit que Wave). Il faut d'abord un contrat soit avec Orange Money (API Web Payment), soit avec un agrégateur comme PayTech ou CinetPay, qui regroupent Wave, Orange Money et la carte. Envoyez-moi la documentation et les clés de test du service choisi pour que je le branche.

## 6. Protection anti-robots à l'inscription (15 min, recommandé)

1. Sur **dash.cloudflare.com › Turnstile**, ajoutez un widget pour le domaine `wi-facture.vercel.app`, en mode « Managed ». Vous obtenez une *site key* et une *secret key*.
2. Sur Vercel, ajoutez `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = la site key, puis **redéployez d'abord**.
3. **Ensuite seulement**, dans Supabase › Authentication › Attack Protection : activez **CAPTCHA protection**, fournisseur Cloudflare Turnstile, et collez la *secret key*.

Si vous inversez les étapes 2 et 3, plus personne ne pourra se connecter tant que le site n'est pas redéployé.

## 7. Relances de réabonnement

Elles sont automatiques une fois `CRON_SECRET`, `RESEND_API_KEY` et `EMAIL_FROM` en place. Chaque matin, à 9 h (heure de Dakar), un email part :

- 7 jours, 3 jours et 1 jour avant la fin du forfait ou de l'essai ;
- le jour où il expire.

Chaque relance n'est envoyée qu'une fois. L'email contient un bouton « Renouveler mon abonnement » qui ouvre directement le paiement.

Dans Administration, le filtre **« À relancer »** liste les entreprises qui expirent sous 15 jours. Le bouton **Relancer** ouvre WhatsApp avec un message déjà rédigé et le lien de paiement.

## 8. Avant d'ouvrir au public : hébergement

- **Vercel** : l'offre gratuite (Hobby) est réservée aux projets non commerciaux. Un service payant doit passer à l'offre **Pro** (environ 20 $ par mois).
- **Supabase** : l'offre gratuite met la base en pause après une semaine sans activité (ce qui vous est déjà arrivé) et ne fait pas de sauvegardes quotidiennes. Pour des clients payants, passez à l'offre **Pro** (environ 25 $ par mois).

## 9. Vérifications finales (15 min, sur votre téléphone)

1. Créez un compte avec un nouvel email et un nouveau numéro. Vous devez recevoir l'email de confirmation à vos couleurs, puis obtenir 14 jours d'essai.
2. Recréez un compte avec le **même numéro** et un autre email. Ce compte doit démarrer en **Gratuit**, sans essai.
3. Ajoutez un produit dans Stock et vérifiez qu'il apparaît dans la Caisse. Faites une vente : le stock doit baisser.
4. « Mot de passe oublié » : l'email arrive et le lien permet de choisir un nouveau mot de passe.
5. Administration : activez Pro 1 mois sur le compte de test. La date d'échéance et le paiement doivent apparaître.
6. Une fois Wave configuré, faites un vrai paiement de 5 000 F.
