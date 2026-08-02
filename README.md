# Sales Chatbot — Symfony + Flask Project

Conversational assistant for sales analysis and prediction (products, stores, promotions), with full authentication (sign-up, email verification, login, password reset).

## Architecture

```
[Browser] → [Symfony :8000]  (UI, auth, conversation history in MySQL)
                     │
                     ▼  HTTP POST /chat
                [Flask :5005]   (NLP, multilingual SentenceTransformer)
```

## 1. Requirements

- PHP >= 8.0, Composer
- MySQL / MariaDB
- Python 3.10+
- Symfony CLI (optional but recommended): https://symfony.com/download

## 2. Installation — Symfony

```bash
cd symfony_project
composer install
```

In `.env`, set :
- `APP_SECRET`: a random string (generate one with `php -r "echo bin2hex(random_bytes(16));"`)
- `DATABASE_URL`: your real MySQL credentials
- `MAILER_DSN`: your real SMTP credentials 

Create the database and tables:

```bash
php bin/console doctrine:database:create
php bin/console make:migration
php bin/console doctrine:migrations:migrate
```

Start the server:

```bash
symfony server:start
```

## 3. Installation — Flask (chatbot API)

```bash
cd flask_app
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

**The data/ folder already contains the cleaned Excel files. Before running the app, generate faq_data.pt by executing the last cell of Chatbot_Modelisation.ipynb and place it in flask_app/models/**

Start the API:

```bash
python app.py
```

## 4. Usage

1. Start Flask (`python app.py`) **then** Symfony (`symfony server:start`)
2. Go to http://localhost:8000/register, create an account.
3. Confirm your email. **In dev**, if you haven't set up a real `MAILER_DSN`, the confirmation link will appear in the logs (`var/log/dev.log`), or you can use [Mailpit](https://github.com/axllent/mailpit) locally to intercept emails visually.
4. Log in, open the assistant, ask your questions.

## 5. Project structure

```
symfony_project/
  src/
    Controller/     SecurityController, RegistrationController, ResetPasswordController,
                     ChatbotController, DashboardController, ProfileController
    Entity/          User, ChatMessage, Conversation, ResetPasswordRequest
    Form/            RegistrationFormType, ResetPasswordRequestFormType, ChangePasswordFormType
    Security/        EmailVerifier
  templates/
    security/        login.html.twig
    registration/     register + confirmation email
    reset_password/   4 templates (request, check_email, reset, email)
    chatbot/          index.html.twig — main chat page (multi-conversation sidebar)
    dashboard/        landing page after login
    shared/           _app_base.html.twig (shared sidebar layout)
  public/
    css/app.css       full design system
    js/chatbot.js      chat page logic

flask_app/
  app.py              Flask API (POST /chat)
  models/             faq_data.pt (embeddings, generated via the notebook)
  data/               cleaned Excel files (already included)
  requirements.txt
```

## 6. Security notes

- Passwords are hashed
- Fixed an authorization flaw: users can only delete their own conversations
- Protected routes require authentication (ROLE_USER), except public pages
- CSRF protection is enabled on all forms