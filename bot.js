import express from "express";

const app = express();
app.use(express.json());

const {
  WHATSAPP_TOKEN,      // jeton d'accès Meta (WhatsApp Cloud API)
  PHONE_NUMBER_ID,     // identifiant du numéro WhatsApp Business
  VERIFY_TOKEN,        // mot de passe libre, choisi par toi
  GROQ_API_KEY,        // clé gratuite sur console.groq.com
  PORT = 3000,
} = process.env;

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
  if (!reponse.ok) throw new Error(`IA : ${reponse.status}`);
  const data = await reponse.json();
  const texteIA = data.choices[0].message.content.trim();
  histo.push({ role: "assistant", content: texteIA });
  historiques.set(numero, histo.slice(-10));
  return texteIA;
}

async function envoyerWhatsApp(numero, texte) {
  await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: numero, type: "text", text: { body: texte } }),
  });
}

app.get("/webhook", (req, res) => {
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === VERIFY_TOKEN) {
    return res.status(200).send(req.query["hub.challenge"]);
  }
  res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    const message = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message) return;
    const numero = message.from;
    if (message.type !== "text") {
      return envoyerWhatsApp(numero, "Pour ce test, écris-moi ton idée en texte. Les messages vocaux arrivent bientôt !");
    }
    const reponse = await demanderIA(numero, message.text.body);
    await envoyerWhatsApp(numero, reponse);
  } catch (err) {
    console.error(err);
  }
});

app.get("/", (req, res) => res.send("Bot KOWA en ligne"));
app.listen(PORT, () => console.log(`Bot KOWA sur le port ${PORT}`));
