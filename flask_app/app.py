from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import torch
import os
from sentence_transformers import SentenceTransformer, util

app = Flask(__name__)
CORS(app)  

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")
DATA_DIR = os.path.join(BASE_DIR, "data")

SEUIL_CONFIANCE = 0.5

# Chargement du modèle et des données 
print("Chargement du modèle SentenceTransformer multilingue...")
model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')

print("Chargement des embeddings FAQ...")
faq_data = torch.load(os.path.join(MODELS_DIR, "faq_data.pt"), weights_only=False)
faq_questions = faq_data["questions"]
faq_intents = faq_data["intents"]
faq_embeddings = faq_data["embeddings"]

print("Chargement des données de ventes (Excel)...")
produits_df = pd.read_excel(os.path.join(DATA_DIR, "produits_clean.xlsx"))
ventes_df = pd.read_excel(os.path.join(DATA_DIR, "ventes_clean.xlsx"))
magasins_df = pd.read_excel(os.path.join(DATA_DIR, "magasins_clean.xlsx"))
clients_df = pd.read_excel(os.path.join(DATA_DIR, "clients_clean.xlsx"))
feedback_df = pd.read_excel(os.path.join(DATA_DIR, "feedbacks_clean.xlsx"))

print(f" Prêt : {len(faq_questions)} questions FAQ, {len(produits_df)} produits, {len(ventes_df)} ventes, "
      f"{len(clients_df)} clients, {len(feedback_df)} avis.")

PRIX_COL = "Prix_EUR" if "Prix_EUR" in produits_df.columns else "Prix"
print(f" Colonne de prix détectée : {PRIX_COL}")

# Fonctions de réponse dynamiques
def rep_prix_produit(text):
    for _, row in produits_df.iterrows():
        if row['Nom_Produit'].lower() in text:
            return f"Le prix de {row['Nom_Produit']} est de {row[PRIX_COL]:.2f} €."
    return "Je n'ai pas trouvé ce produit, pouvez-vous préciser son nom exact ?"


def rep_produit_moins_cher(text):
    row = produits_df.loc[produits_df[PRIX_COL].idxmin()]
    return f"Le produit le moins cher est {row['Nom_Produit']} ({row['Catégorie']}) à {row[PRIX_COL]:.2f} €."


def rep_produit_plus_cher(text):
    row = produits_df.loc[produits_df[PRIX_COL].idxmax()]
    return f"Le produit le plus cher est {row['Nom_Produit']} ({row['Catégorie']}) à {row[PRIX_COL]:.2f} €."


def rep_categories_disponibles(text):
    cats = sorted(produits_df['Catégorie'].unique())
    return "Nos catégories de produits sont : " + ", ".join(cats) + "."


def rep_produits_categorie(text):
    for cat in produits_df['Catégorie'].unique():
        if cat.lower() in text:
            noms = produits_df[produits_df['Catégorie'] == cat]['Nom_Produit'].head(5).tolist()
            return f"Voici quelques produits de la catégorie {cat} : " + ", ".join(noms) + "."
    return "Quelle catégorie vous intéresse ? (Informatique, Jeux, Électronique, Accessoires, Maison...)"


def rep_produit_plus_vendu(text):
    ventes_par_produit = ventes_df.groupby('Nom_Produit')['Quantite'].sum()
    top = ventes_par_produit.idxmax()
    qte = ventes_par_produit.max()
    return f"Notre produit le plus vendu est {top}, avec {qte} unités vendues."


def rep_magasins_disponibles(text):
    villes = sorted(magasins_df['Ville'].unique())
    return f"Nous avons {len(magasins_df)} magasins, situés à : " + ", ".join(villes) + "."


def rep_meilleur_magasin(text):
    ca_par_magasin = ventes_df.groupby('Nom_Magasin')['Montant_Vente'].sum()
    top = ca_par_magasin.idxmax()
    ca = ca_par_magasin.max()
    return f"Notre magasin le plus performant est {top}, avec {ca:,.0f} € de chiffre d'affaires."


def rep_remise_disponible(text):
    moy = ventes_df['Remise'].mean() * 100
    maxi = ventes_df['Remise'].max() * 100
    return f"La remise moyenne appliquée est de {moy:.1f} %, avec des promotions allant jusqu'à {maxi:.0f} %."


def rep_marque_produit(text):
    for m in produits_df['Marque'].unique():
        if m.lower() in text:
            noms = produits_df[produits_df['Marque'] == m]['Nom_Produit'].head(5).tolist()
            return f"Voici nos produits de la marque {m} : " + ", ".join(noms) + "."
    marques = sorted(produits_df['Marque'].unique())[:10]
    return "Parmi nos marques disponibles : " + ", ".join(marques) + "..."


def rep_note_produit(text):
    for _, row in produits_df.iterrows():
        if row['Nom_Produit'].lower() in text:
            notes = feedback_df[feedback_df['Produit_ID'] == row['Produit_ID']]['Note']
            if len(notes) == 0:
                return f"Nous n'avons pas encore d'avis clients sur {row['Nom_Produit']}."
            return f"{row['Nom_Produit']} a une note moyenne de {notes.mean():.1f}/5 ({len(notes)} avis)."
    return "De quel produit parlez-vous ? Précisez son nom exact."


def rep_profil_clients(text):
    nb = len(clients_df)
    age_moy = clients_df['Age'].mean()
    top_villes = clients_df['Ville'].value_counts().head(3).index.tolist()
    return f"Nous avons {nb} clients, d'âge moyen {age_moy:.0f} ans, principalement à {', '.join(top_villes)}."


def rep_livraison(text):
    return "Nous livrons partout en France sous 2 à 5 jours ouvrés."


def rep_paiement(text):
    return "Nous acceptons la carte bancaire, PayPal, et le paiement en 3x sans frais."


def rep_retour(text):
    return "Vous disposez de 14 jours pour retourner un article, remboursement sous 5 jours après réception du colis."


def rep_contact(text):
    return "Vous pouvez nous contacter au 01 23 45 67 89 ou par email à contact@monentreprise.com."


INTENT_HANDLERS = {
    "prix_produit": rep_prix_produit,
    "produit_moins_cher": rep_produit_moins_cher,
    "produit_plus_cher": rep_produit_plus_cher,
    "categories_disponibles": rep_categories_disponibles,
    "produits_categorie": rep_produits_categorie,
    "produit_plus_vendu": rep_produit_plus_vendu,
    "magasins_disponibles": rep_magasins_disponibles,
    "meilleur_magasin": rep_meilleur_magasin,
    "remise_disponible": rep_remise_disponible,
    "marque_produit": rep_marque_produit,
    "note_produit": rep_note_produit,
    "profil_clients": rep_profil_clients,
    "livraison": rep_livraison,
    "paiement": rep_paiement,
    "retour": rep_retour,
    "contact": rep_contact,
}


def get_chatbot_response(user_input: str) -> str:
    text = user_input.lower().strip()
    if not text:
        return "Pouvez-vous reformuler votre question ?"

    emb = model.encode(text, convert_to_tensor=True)
    scores = util.pytorch_cos_sim(emb, faq_embeddings)[0]
    best_idx = scores.argmax().item()
    best_score = scores[best_idx].item()

    if best_score < SEUIL_CONFIANCE:
        return "Désolé, je n'ai pas de réponse adaptée à votre question. Pouvez-vous reformuler ?"

    intent = faq_intents[best_idx]
    return INTENT_HANDLERS[intent](text)

# Routes
@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True)
    if not data or "message" not in data or not data["message"].strip():
        return jsonify({"error": "Le champ 'message' est requis."}), 400

    try:
        reponse = get_chatbot_response(data["message"])
        return jsonify({"response": reponse})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5005, debug=True)
