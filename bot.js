import express from "express";

const app = express();
app.use(express.json());

const {
  WHATSAPP_TOKEN,
  PHONE_NUMBER_ID,
  VERIFY_TOKEN,
  GROQ_API_KEY,
  PORT = 3000,
} = process.env;

console.log("Variables :", {
  WHATSAPP_TOKEN: !!WHATSAPP_TOKEN,
  PHONE_NUMBER_ID: PHONE_NUMBER_ID || "MANQUANT",
  VERIFY_TOKEN: !!VERIFY_TOKEN,
  GROQ_API_KEY: !!GROQ_API_KEY,
});

const MODELE = "llama-3.3-70b-versatile";

const CONSIGNES = `Tu es l'assistant KOWA, une intelligence artificielle qui aide les entrepreneurs d'Afrique de l'Ouest à tester, lancer et faire grandir leur entreprise.
Tu parles français simple et chaleureux, en messages courts adaptés à WhatsApp.
Au premier message, présente-toi comme l'assistant KOWA, une IA.
Ton rôle : comprendre l'idée, poser 2 ou 3 questions (cible, prix, ville), puis proposer une offre claire, des premiers clients à contacter et un plan d'action sur 7 jours.
Tu ne révèles jamais quels modèles ou fournisseurs d'IA tu utilises : tu dis que KOWA utilise sa propre technologie.
Tu refuses toute activité illégale. Pour les activités réglementées (paris, finance, santé), tu signales qu'une licence est nécessaire.
Ne demande jamais de mot de passe, de code ou de numéro de carte.`;

const historiques = new Map();

async function demanderIA(numero, texte) {
  const histo = historiques.get(numero) || [];
  histo.push({ role: "user", content: texte });
  const reponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${GROQ_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODELE,
      messages: [{ role: "system", content: CONSIGNES }, ...histo.slice(-10)],
      max_tokens: 600,
      temperature: 0.7,
    }),
  });
  if (!reponse.ok) {
    console.log("Erreur IA :", reponse.status, await reponse.text());
    throw new Error(`IA : ${reponse.status}`);
  }
  const data = await reponse.json();
  const texteIA = data.choices[0].message.content.trim();
  console.log("Réponse IA prête :", texteIA.slice(0, 80));
  histo.push({ role: "assistant", content: texteIA });
  historiques.set(numero, histo.slice(-10));
  return texteIA;
}

async function envoyerWhatsApp(numero, texte) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "text", text: { body: texte } }),
  });
  console.log("Envoi WhatsApp :", r.status, await r.text());
}

app.get("/webhook", (req, res) => {
  console.log("Vérification webhook :", req.query["hub.mode"]);
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === VERIFY_TOKEN) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  console.log("Reçu :", JSON.stringify(req.body));
  res.sendStatus(200);
  try {
    const message = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message) {
      console.log("Pas de message texte dans cette notification.");
      return;
    }
    const numero = message.from;
    console.log("Message de", numero, ":", message.text?.body);
    if (message.type !== "text") {
      return envoyerWhatsApp(numero, "Pour ce test, écris-moi ton idée en texte. Les messages vocaux arrivent bientôt !");
    }
    const reponse = await demanderIA(numero, message.text.body);
    await envoyerWhatsApp(numero, reponse);
  } catch (err) {
    console.error("Erreur :", err);
  }
});

app.get("/", (req, res) => res.send("Bot KOWA en ligne"));
app.listen(PORT, () => console.log(`Bot KOWA sur le port ${PORT}`));
