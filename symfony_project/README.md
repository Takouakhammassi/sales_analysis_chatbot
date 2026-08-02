# Chatbot Ventes — Projet Symfony + Flask

Assistant conversationnel pour l'analyse et la prédiction des ventes (produits, magasins, promotions), avec authentification complète (inscription, vérification email, connexion, mot de passe oublié).

## Architecture

```
[Navigateur] → [Symfony :8000]  (interface, auth, historique en base MySQL)
                     │
                     ▼  HTTP POST /chat
                [Flask :5005]   (NLP, SentenceTransformer multilingue)
```

## 1. Prérequis

- PHP >= 8.0, Composer
- MySQL / MariaDB (XAMPP, WAMP, ou installation locale)
- Python 3.10+
- Symfony CLI (optionnel mais recommandé) : https://symfony.com/download

## 2. Installation — Symfony

```bash
cd symfony_project
composer install
```

Copiez `.env` en `.env.local` et adaptez les valeurs réelles (ne modifiez jamais `.env` directement, il est versionné) :

```bash
cp .env .env.local
```

Dans `.env.local`, réglez au minimum :
- `APP_SECRET` : une chaîne aléatoire (générez-en une avec `php -r "echo bin2hex(random_bytes(16));"`)
- `DATABASE_URL` : vos identifiants MySQL réels
- `MAILER_DSN` : vos identifiants SMTP réels (ex: Gmail avec un **app password**, jamais votre mot de passe principal)

Créez la base de données et les tables :

```bash
php bin/console doctrine:database:create
php bin/console make:migration
php bin/console doctrine:migrations:migrate
```

Lancez le serveur :

```bash
symfony server:start
# ou : php -S localhost:8000 -t public
```

→ Application disponible sur **http://localhost:8000**

## 3. Installation — Flask (API du chatbot)

```bash
cd flask_app
python -m venv venv
source venv/bin/activate   # Windows : venv\Scripts\activate
pip install -r requirements.txt
```

**Important** : le dossier `data/` contient déjà vos 5 fichiers Excel nettoyés (`Produits_clean.xlsx`, `Ventes_Consolidees.xlsx`, `Magasins_clean.xlsx`, `Clients_clean.xlsx`, `FeedbackVentes_clean.xlsx`) — Flask les relit directement au démarrage. Le dossier `models/` est vide au départ : il ne doit contenir que **`faq_data.pt`** (les embeddings du modèle NLP), trop volumineux pour être fourni directement. Générez-le en exécutant la **dernière cellule** du notebook `Chatbot_Modelisation.ipynb` (section 7 "Sauvegarde pour le déploiement"), puis placez le `faq_data.pt` téléchargé dans `flask_app/models/`.

Lancez l'API :

```bash
python app.py
```

→ API disponible sur **http://localhost:5005** (testez avec `curl http://localhost:5005/health`)

## 4. Utilisation

1. Démarrez Flask (`python app.py`) **puis** Symfony (`symfony server:start`) — dans cet ordre, sinon les premiers messages échoueront le temps que Flask démarre.
2. Allez sur http://localhost:8000/register, créez un compte.
3. Vérifiez l'email de confirmation. **En dev**, si vous n'avez pas configuré de vrai `MAILER_DSN`, les emails s'afficheront dans les logs (`var/log/dev.log`) ou vous pouvez utiliser [Mailpit](https://github.com/axllent/mailpit) en local pour les intercepter visuellement.
4. Connectez-vous, ouvrez l'assistant, posez vos questions.

## 5. Structure du projet

```
symfony_project/
  src/
    Controller/     SecurityController, RegistrationController, ResetPasswordController,
                     ChatbotController, DashboardController, ProfileController
    Entity/          User, ChatMessage, ResetPasswordRequest
    Form/            RegistrationFormType, ResetPasswordRequestFormType, ChangePasswordFormType
    Security/        EmailVerifier
  templates/
    security/        login.html.twig
    registration/     register + email de confirmation
    reset_password/   4 templates (request, check_email, reset, email)
    chatbot/          index.html.twig — page principale
    dashboard/        accueil après connexion
    shared/           _app_base.html.twig (sidebar commune)
  public/
    css/app.css       design system complet
    js/chatbot.js      logique de la page de chat

flask_app/
  app.py              API Flask (POST /chat)
  models/             faq_data.pt (embeddings, à générer via le notebook)
  data/               fichiers Excel nettoyés (déjà fournis)
  requirements.txt
```

## 6. Notes de sécurité pour votre rapport de projet

- Les mots de passe sont hashés (`password_hashers: algorithm: auto`, bcrypt/argon2 selon l'environnement), jamais stockés en clair.
- L'ancienne version du `ChatbotController` acceptait un `userId` arbitraire dans l'URL pour supprimer une conversation (`/chatbot/conversation/delete/{userId}`) — n'importe quel utilisateur connecté pouvait donc supprimer les messages de n'importe qui. **Corrigé** : la route utilise maintenant systématiquement l'utilisateur authentifié (`$this->getUser()`), plus jamais un ID fourni par le client.
- Chaque route protégée passe par `access_control` dans `security.yaml` (`ROLE_USER` requis partout sauf `/login`, `/register`, `/reset-password`, `/verify/email`).
- CSRF activé sur tous les formulaires (login, inscription, reset password).
