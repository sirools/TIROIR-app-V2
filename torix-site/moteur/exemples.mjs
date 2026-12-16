// Ce avec quoi le modèle de Torix est entraîné : des questions inventées pour
// l'occasion, rangées par sujet. Aucun message de visiteur n'y entre.
// Après une modification : node moteur/entrainer.mjs
const lines = text => text.trim().split('\n').map(line => line.trim()).filter(Boolean)

export const EXEMPLES = {
  salut: {
    fr: lines(`bonjour
      salut
      bonsoir Torix
      coucou
      hello Torix
      bonjour comment allez-vous
      ça va ?
      salut Torix tu vas bien
      bonjour à vous
      allô
      il y a quelqu'un
      enchanté`),
    en: lines(`hello
      hi
      hi Torix
      good morning
      good evening
      hey there
      how are you
      how are you doing
      nice to meet you
      is anyone there`),
  },
  merci: {
    fr: lines(`merci
      merci beaucoup
      merci Torix
      c'est gentil merci
      super merci
      parfait merci pour votre aide
      ok merci
      génial
      bravo c'est très bien
      d'accord`),
    en: lines(`thank you
      thanks
      thanks a lot
      great thanks
      thank you for your help
      perfect thank you
      ok thanks
      awesome
      well done
      okay`),
  },
  aurevoir: {
    fr: lines(`au revoir
      à bientôt
      bonne journée
      bonne soirée
      je m'en vais
      salut à plus
      à la prochaine
      bonne nuit
      adieu
      je dois partir`),
    en: lines(`goodbye
      bye
      see you soon
      have a nice day
      good night
      bye bye
      see you later
      I have to go
      take care
      farewell`),
  },
  qui: {
    fr: lines(`qui êtes-vous
      qui es-tu
      c'est quoi Torix
      qu'est-ce que Torix
      présentez-vous
      présente-toi
      Torix c'est qui
      à quoi sert Torix
      parlez-moi de Torix
      parle-moi de toi
      expliquez-moi ce qu'est Torix
      quel est votre nom
      comment vous appelez-vous
      je ne connais pas Torix
      quel est le but de Torix
      dites-moi qui vous êtes`),
    en: lines(`who are you
      what is Torix
      what's Torix
      introduce yourself
      tell me about yourself
      tell me about Torix
      what is your name
      what's Torix for
      what is the purpose of Torix
      explain what Torix is
      I don't know Torix
      what are you`),
  },
  modele: {
    fr: lines(`quel modèle d'IA utilisez-vous
      êtes-vous basé sur ChatGPT
      c'est Claude derrière
      utilisez-vous Anthropic
      utilisez-vous OpenAI
      tournez-vous avec GPT
      sur quel modèle reposez-vous
      est-ce un modèle fait maison
      est-ce votre propre modèle
      comment fonctionnez-vous
      comment marche votre intelligence
      qui a entraîné le modèle
      comment avez-vous été entraîné
      dépendez-vous d'un fournisseur
      êtes-vous un modèle de langage
      êtes-vous un LLM
      c'est Gemini ou Mistral derrière
      quelle technologie utilisez-vous
      comment êtes-vous fait techniquement`),
    en: lines(`which AI model do you use
      are you based on ChatGPT
      is this Claude
      do you use Anthropic
      do you use OpenAI
      are you running on GPT
      what model are you
      is it a homemade model
      is it your own model
      how do you work
      how does your intelligence work
      who trained the model
      how were you trained
      are you a language model
      are you an LLM
      what technology do you use`),
  },
  chatbot: {
    fr: lines(`êtes-vous un chatbot
      tu es un chatbot
      c'est un bot
      vous êtes un robot conversationnel
      encore un chatbot
      c'est juste un chatbot
      êtes-vous un robot
      un simple agent conversationnel
      quelle différence avec un chatbot`),
    en: lines(`are you a chatbot
      is this a bot
      you are a chatbot
      just another chatbot
      are you a robot
      it's only a chat bot
      what's the difference with a chatbot
      is it a conversational agent`),
  },
  conscience: {
    fr: lines(`êtes-vous humain
      êtes-vous une vraie personne
      est-ce que je parle à une personne
      êtes-vous conscient
      avez-vous une conscience
      avez-vous des émotions
      ressentez-vous quelque chose
      êtes-vous vivant
      est-ce que tu m'aimes
      avez-vous des sentiments
      y a-t-il un humain derrière`),
    en: lines(`are you human
      are you a real person
      am I talking to a person
      are you conscious
      do you have feelings
      do you have emotions
      are you alive
      are you sentient
      do you love me
      is there a human behind this`),
  },
  createur: {
    fr: lines(`qui a créé Torix
      qui vous a créé
      qui t'a inventé
      qui est Clément Ougier
      qui est votre créateur
      qui est derrière Torix
      qui est le fondateur
      parlez-moi de Clément
      qui vous a fabriqué
      où êtes-vous basé
      d'où venez-vous
      c'est une entreprise française`),
    en: lines(`who created Torix
      who made you
      who invented you
      who is Clément Ougier
      who is your creator
      who is behind Torix
      who is the founder
      tell me about Clément
      who built you
      where are you based
      where do you come from`),
  },
  licence: {
    fr: lines(`à qui appartient Torix
      à qui appartient le modèle
      qui est propriétaire de Torix
      comment obtenir une licence
      combien coûte la licence
      quel est le prix de la licence
      je veux acheter une licence
      est-ce que Torix est gratuit
      est-ce que c'est gratuit
      faut-il payer pour utiliser Torix
      puis-je utiliser Torix dans mon entreprise
      puis-je utiliser Torix dans mon application
      est-ce open source
      peut-on copier le code de Torix
      Torix est-il protégé
      je voudrais intégrer Torix dans mon produit
      quelles sont les conditions d'utilisation de la licence
      comment acheter Torix
      c'est payant`),
    en: lines(`who owns Torix
      who owns the model
      how can I get a license
      how much is the license
      what is the price of the license
      I want to buy a license
      is Torix free
      is it free
      do I have to pay to use Torix
      can I use Torix in my company
      can I use Torix in my app
      is it open source
      can I copy the code of Torix
      I would like to integrate Torix into my product
      how do I buy Torix
      license terms`),
  },
  donnees: {
    fr: lines(`que faites-vous de mes données
      mes données sont-elles en sécurité
      gardez-vous mes messages
      enregistrez-vous la conversation
      où vont mes messages
      est-ce confidentiel
      revendez-vous les données
      est-ce que vous apprenez de mes messages
      vous entraînez-vous avec mes données
      respectez-vous le RGPD
      et ma vie privée
      qui peut lire ce que j'écris
      de quoi Torix se nourrit
      quelles données utilise Torix
      ma voix est-elle enregistrée
      pouvez-vous supprimer mes données`),
    en: lines(`what do you do with my data
      is my data safe
      do you keep my messages
      do you record the conversation
      do you store my messages
      is what I type saved
      where do my messages go
      is it confidential
      do you sell data
      do you learn from my messages
      do you train on my data
      are you GDPR compliant
      what about my privacy
      who can read what I write
      what data does Torix use
      is my voice recorded
      can you delete my data`),
  },
  web4: {
    fr: lines(`c'est quoi le web 4.0
      qu'est-ce que le web 4
      le web 4.0 ça veut dire quoi
      expliquez-moi le web 4.0
      quelle différence avec le web 3
      pourquoi parlez-vous de web 4.0
      parlez-moi du web 4.0
      le web à qui l'on parle
      le futur du web
      quel est l'avenir d'internet`),
    en: lines(`what is web 4.0
      what's web 4
      what does web 4.0 mean
      explain web 4.0
      what's the difference with web 3
      why do you talk about web 4.0
      tell me about web 4.0
      the web you talk to
      the future of the web
      the future of the internet`),
  },
  services: {
    fr: lines(`quels sont vos services
      que propose Torix
      c'est quoi Torix Skills
      c'est quoi Torix Match
      c'est quoi Torix Studio
      c'est quoi Torix Ventures
      parlez-moi de l'écosystème
      pouvez-vous m'aider à trouver des missions
      je cherche des missions freelance
      je suis indépendant que pouvez-vous m'apporter
      que fait Torix pour les indépendants
      comment trouver des clients
      cartographier mes compétences
      quels produits proposez-vous`),
    en: lines(`what services do you offer
      what does Torix offer
      what is Torix Skills
      what is Torix Match
      what is Torix Studio
      what is Torix Ventures
      tell me about the ecosystem
      can you help me find client work
      I'm looking for freelance work
      I'm a freelancer what can you do for me
      what does Torix do for independents
      how can I find clients
      map my skills
      what products do you have`),
  },
  programmes: {
    fr: lines(`quels sont vos programmes
      proposez-vous des formations
      je veux apprendre l'IA
      combien coûte la masterclass
      c'est quoi le sprint IA
      combien coûte le sprint
      prix des formations
      quels sont les tarifs des programmes
      formation intelligence artificielle
      je débute en IA quelle formation choisir
      le sprint accompagné c'est quoi
      combien de jours dure la masterclass
      avez-vous des cours pour débutants`),
    en: lines(`what are your programs
      do you offer training
      I want to learn AI
      how much is the masterclass
      what is the AI sprint
      how much does the sprint cost
      price of the courses
      program prices
      artificial intelligence training
      I'm a beginner which course should I choose
      what is the guided sprint
      how long is the masterclass
      do you have beginner classes`),
  },
  residence: {
    fr: lines(`c'est quoi la résidence
      parlez-moi de la résidence créative
      combien coûte la résidence
      où se passe la résidence
      quand a lieu la résidence
      comment candidater à la résidence
      l'hébergement est-il inclus
      les repas sont-ils compris
      combien de participants à la résidence
      Torix Creative Residency
      le programme immersif
      prix de la résidence par jour`),
    en: lines(`what is the residency
      tell me about the creative residency
      how much is the residency
      where does the residency take place
      when is the residency
      how do I apply for the residency
      is accommodation included
      are meals included
      how many people in the residency
      the immersive program
      residency price per day`),
  },
  devis: {
    fr: lines(`je voudrais un devis
      proposez-vous des prestations de design
      j'ai besoin d'un designer
      je cherche un UX designer
      donnez-vous des cours d'UX design
      organisez-vous des workshops
      un atelier dans mon coworking
      une mission de design produit
      pouvez-vous faire mon site internet
      qu'est-ce qui est disponible maintenant
      que puis-je acheter aujourd'hui
      demander un devis`),
    en: lines(`I would like a quote
      do you offer design services
      I need a designer
      I'm looking for a UX designer
      do you teach UX design
      do you run workshops
      a workshop in my coworking space
      a product design project
      can you build my website
      what is available now
      what can I buy today
      request a quote`),
  },
  abonnements: {
    fr: lines(`quels sont les abonnements
      combien coûte l'abonnement
      c'est quoi Torix Essential
      c'est quoi Torix Pro
      différence entre Pro et Studio
      prix par mois
      y a-t-il une formule mensuelle
      je veux m'abonner
      Torix AI abonnement
      quelles sont les offres mensuelles`),
    en: lines(`what subscriptions do you have
      how much is the subscription
      what is Torix Essential
      what is Torix Pro
      difference between Pro and Studio
      price per month
      is there a monthly plan
      I want to subscribe
      Torix AI subscription
      what are the monthly plans`),
  },
  lab: {
    fr: lines(`c'est quoi le Lab
      c'est quoi le Torix Lab
      sur quoi travaillez-vous en recherche
      quels sont les axes de recherche
      parlez-moi du laboratoire
      comment collaborer avec le Lab
      je veux proposer une collaboration
      je suis chercheur comment participer
      je suis développeur comment contribuer
      avez-vous une API
      y a-t-il un kit de développement
      internet des objets
      quels prototypes avez-vous`),
    en: lines(`what is the Lab
      what is Torix Lab
      what are you researching
      what are the research areas
      tell me about the laboratory
      how can I work with the Lab
      I want to propose a collaboration
      I'm a researcher how can I take part
      I'm a developer how can I contribute
      do you have an API
      is there an SDK
      internet of things
      what prototypes do you have`),
  },
  jeux: {
    fr: lines(`Torix et les jeux vidéo
      pouvez-vous créer un boss de donjon
      c'est quoi le Grippe-sou
      parlez-moi du labyrinthe
      l'IA dans les jeux vidéo
      faites-vous des jeux
      un boss de donjon
      je développe un jeu vidéo
      le labyrinthe Torix 360
      créer un personnage de jeu
      comment bat-on le boss`),
    en: lines(`Torix and video games
      can you create a dungeon boss
      who is Grippe-sou
      tell me about the labyrinth
      AI in video games
      do you make games
      a dungeon boss
      I'm developing a video game
      the Torix 360 labyrinth
      create a game character
      how do you beat the boss`),
  },
  assurance: {
    fr: lines(`Torix et les assurances
      comment Torix aide avec mon assurance
      j'ai été cambriolé que faire pour l'assurance
      j'ai eu un dégât des eaux
      préparer un dossier de sinistre
      mon assureur peut-il voir mes objets
      serai-je remboursé automatiquement
      je suis assureur
      travaillez-vous avec des assureurs
      déclarer un sinistre
      prouver la valeur de mes biens à l'assurance
      relier mes objets à mon assurance`),
    en: lines(`Torix and insurance
      how does Torix help with my insurance
      I was burgled what about the insurance
      I had a flood at home
      prepare an insurance claim
      can my insurer see my belongings
      will I be paid automatically
      I work for an insurance company
      do you work with insurers
      file a claim
      prove the value of my belongings to the insurance
      connect my belongings to my insurance`),
  },
  corruption: {
    fr: lines(`Torix contre la corruption
      un outil anti-corruption
      comment luttez-vous contre la corruption
      pouvez-vous détecter une fraude
      Torix et la fraude
      traçabilité des décisions
      lutte anticorruption
      savoir qui a modifié une information
      comment garder une trace fiable
      dénoncer un pot-de-vin`),
    en: lines(`Torix against corruption
      an anti-corruption tool
      how do you fight corruption
      can you detect fraud
      Torix and fraud
      traceability of decisions
      anti corruption
      know who changed a piece of information
      how to keep a reliable trail
      report a bribe`),
  },
  appareils: {
    fr: lines(`sur quels appareils marche Torix
      est-ce que ça marche sur iPhone
      est-ce que ça marche sur Android
      mon téléphone est-il compatible
      marche-t-il sur un vieux téléphone
      j'ai un téléphone à touches
      peut-on appeler Torix
      quel est le numéro de téléphone
      y a-t-il une application
      faut-il un smartphone
      ma grand-mère peut-elle utiliser Torix
      puis-je vous parler avec le micro
      où télécharger l'application`),
    en: lines(`which devices does Torix work on
      does it work on iPhone
      does it work on Android
      is my phone compatible
      does it work on an old phone
      I have a phone with keys
      can I call Torix
      what is the phone number
      is there an app
      do I need a smartphone
      can my grandmother use Torix
      can I talk to you with the microphone
      where can I download the app`),
  },
  objets: {
    fr: lines(`comment Torix comprend les objets
      pourquoi les objets
      la mémoire des objets
      pouvez-vous reconnaître un objet en photo
      la montre de mon grand-père
      garder l'histoire de mes objets
      faire l'inventaire de ma maison
      transmettre mes souvenirs à ma famille
      que savent mes objets de moi
      ranger mes affaires
      envoyer une photo d'un objet`),
    en: lines(`how does Torix understand objects
      why objects
      the memory of objects
      can you recognize an object in a photo
      my grandfather's watch
      keep the story of my belongings
      make an inventory of my home
      pass on my memories to my family
      what do my belongings know about me
      tidy up my things
      send a picture of an object`),
  },
  manifeste: {
    fr: lines(`c'est quoi le manifeste
      où lire le manifeste
      quelles sont vos valeurs
      quels sont vos principes
      quelles règles suivez-vous
      en quoi croyez-vous
      quelle est votre philosophie
      quelle est votre éthique
      quelle est la vision de Torix`),
    en: lines(`what is the manifesto
      where can I read the manifesto
      what are your values
      what are your principles
      what rules do you follow
      what do you believe in
      what is your philosophy
      what are your ethics
      what is the vision of Torix`),
  },
  contact: {
    fr: lines(`comment vous contacter
      comment contacter Clément
      quelle est votre adresse mail
      je voudrais écrire à Clément
      comment s'inscrire
      comment rejoindre la liste d'attente
      où est le formulaire
      je veux m'inscrire
      je veux parler à quelqu'un
      prendre rendez-vous
      je suis journaliste
      comment vous soutenir`),
    en: lines(`how can I contact you
      how do I contact Clément
      what is your email address
      I would like to write to Clément
      how do I sign up
      how do I join the waitlist
      where is the form
      I want to register
      I want to talk to someone
      book an appointment
      I'm a journalist
      how can I support you`),
  },
  capacites: {
    fr: lines(`que savez-vous faire
      que peux-tu faire
      de quoi peut-on parler
      quelles questions puis-je poser
      comment pouvez-vous m'aider
      aidez-moi
      j'ai besoin d'aide
      à quoi pouvez-vous répondre
      quelles sont vos limites
      êtes-vous capable de tout faire
      je ne sais pas quoi demander
      comment ça marche cette page`),
    en: lines(`what can you do
      what are you able to do
      what can we talk about
      what can I ask you
      how can you help me
      help me
      I need help
      what questions can you answer
      what are your limits
      can you do everything
      I don't know what to ask
      how does this page work`),
  },
  quand: {
    fr: lines(`quand Torix sera-t-il disponible
      quelle est la date de lancement
      quand ouvrez-vous
      c'est pour quand
      quand sort Torix
      est-ce déjà disponible
      la bêta dure jusqu'à quand
      quand sera prêt le service
      c'est quoi la version bêta
      où en est le projet`),
    en: lines(`when will Torix be available
      what is the launch date
      when do you open
      when is it coming
      when does Torix come out
      is it already available
      how long will the beta last
      when will the service be ready
      what is the beta version
      how far along is the project`),
  },
  tiroir: {
    fr: lines(`c'est quoi Tiroir
      quel est le lien avec Tiroir
      Torix et Tiroir
      l'application Tiroir
      tiroir.app
      la campagne Ulule de Tiroir`),
    en: lines(`what is Tiroir
      what's the link with Tiroir
      Torix and Tiroir
      the Tiroir app
      tiroir.app
      the Tiroir crowdfunding campaign`),
  },
  idee: {
    fr: lines(`aidez-moi à éclaircir une idée
      j'ai une idée
      j'ai une idée de projet
      je veux lancer un projet
      aidez-moi à réfléchir
      je voudrais clarifier mon projet
      j'ai un projet mais je ne sais pas par où commencer
      je veux créer mon entreprise
      comment structurer mon idée
      on peut travailler sur mon idée
      je suis bloqué sur mon projet`),
    en: lines(`help me clarify an idea
      I have an idea
      I have a project idea
      I want to start a project
      help me think
      I'd like to clarify my project
      I have a project but don't know where to start
      I want to start a business
      how do I structure my idea
      can we work on my idea
      I'm stuck on my project`),
  },
  suite: {
    fr: lines(`dites-m'en plus
      en savoir plus
      continuez
      c'est-à-dire
      pouvez-vous développer
      et ensuite
      plus de détails
      expliquez davantage
      je n'ai pas compris
      pouvez-vous répéter`),
    en: lines(`tell me more
      more details
      go on
      what do you mean
      can you elaborate
      and then
      explain further
      I didn't understand
      can you repeat that
      continue`),
  },
  conseil: {
    fr: lines(`j'ai mal au ventre
      quel médicament prendre
      je suis malade que faire
      dois-je voir un médecin
      ai-je le droit de licencier
      mon propriétaire veut m'expulser
      puis-je attaquer en justice
      où investir mon argent
      dois-je acheter du bitcoin
      comment payer moins d'impôts
      est-ce grave docteur
      un conseil juridique`),
    en: lines(`my stomach hurts
      which medicine should I take
      I'm sick what should I do
      should I see a doctor
      can I sue someone
      my landlord wants to evict me
      is it legal to fire someone
      where should I invest my money
      should I buy bitcoin
      how do I pay less tax
      legal advice`),
  },
  sobre: {
    fr: lines(`Torix est-il écologique
      quel est votre impact sur l'environnement
      combien d'énergie consommez-vous
      fonctionnez-vous sans internet
      ça marche hors ligne
      Torix marche-t-il sans connexion
      et la planète
      l'IA pollue beaucoup
      utilisez-vous des centres de données
      quelle est l'empreinte carbone de Torix
      peut-on l'utiliser sans le web`),
    en: lines(`is Torix eco-friendly
      what is your impact on the environment
      how much energy do you use
      do you work without internet
      does it work offline
      does Torix work without a connection
      what about the planet
      AI pollutes a lot
      do you use data centers
      what is the carbon footprint of Torix
      can I use it without the web`),
  },
  langues: {
    fr: lines(`quelles langues parlez-vous
      parlez-vous français
      parlez-vous anglais
      pouvez-vous lire les textes de Mésopotamie
      déchiffrez-vous le cunéiforme
      lire une tablette sumérienne
      les langues anciennes
      traduire l'akkadien
      Torix et la Mésopotamie`),
    en: lines(`which languages do you speak
      do you speak French
      do you speak English
      can you read texts from Mesopotamia
      do you decipher cuneiform
      read a Sumerian tablet
      ancient languages
      translate Akkadian
      Torix and Mesopotamia`),
  },
  equipe: {
    fr: lines(`c'est quoi un Torixien
      qui sont les Torixiens
      comment devenir Torixien
      comment rejoindre l'équipe
      recrutez-vous
      je veux travailler avec vous
      qui fait partie de l'équipe Torix
      cherchez-vous des bénévoles
      avez-vous des offres d'emploi
      envoyer ma candidature pour un poste`),
    en: lines(`what is a Torixian
      who are the Torixians
      how do I become a Torixian
      how do I join the team
      are you hiring
      I want to work with you
      who is on the Torix team
      are you looking for volunteers
      do you have job openings
      send my application for a job`),
  },
  prix: {
    fr: lines(`combien ça coûte
      c'est combien
      quel est le prix
      quels sont vos tarifs
      c'est cher
      combien dois-je payer`),
    en: lines(`how much is it
      how much does it cost
      what is the price
      what are your prices
      is it expensive
      how much do I have to pay`),
  },
  partenaires: {
    fr: lines(`quels sont vos partenaires
      avec qui travaillez-vous
      êtes-vous partenaire de Dassault Systèmes
      faites-vous partie de la French Tech
      êtes-vous membre d'un réseau
      êtes-vous soutenu par l'État
      avez-vous des investisseurs
      qui vous finance
      travaillez-vous avec une grande entreprise`),
    en: lines(`who are your partners
      who do you work with
      are you a partner of Dassault Systèmes
      are you part of the French Tech
      are you a member of a network
      are you backed by the government
      do you have investors
      who funds you
      do you work with a big company`),
  },
  francais: {
    fr: lines(`Torix est-il français
      est-ce une IA française
      êtes-vous français
      est-ce fabriqué en France
      l'IA est-elle vraiment française`),
    en: lines(`is Torix French
      is it a French AI
      are you from France
      is it made in France
      is the AI really French`),
  },
  critique: {
    fr: lines(`tu es nul
      vous êtes nul
      c'est nul
      tu es bête
      vous ne servez à rien
      ça ne marche pas
      mauvaise réponse
      ce n'est pas ce que je demande
      vous vous trompez
      c'est faux`),
    en: lines(`you are useless
      you suck
      this is bad
      you are stupid
      it doesn't work
      wrong answer
      that's not what I asked
      you are wrong
      that's false
      this is rubbish`),
  },
  hors: {
    fr: lines(`quelle est la capitale du Japon
      quel temps fait-il demain
      qui a gagné le match hier
      donnez-moi une recette de crêpes
      écrivez-moi un poème
      racontez-moi une blague
      traduisez ce texte en espagnol
      combien font douze fois treize
      qui est le président de la République
      quel film regarder ce soir
      écris une lettre de motivation
      corrige mon orthographe
      résume ce livre
      quelle heure est-il
      comment réparer un vélo
      pourquoi le ciel est bleu
      raconte-moi l'histoire de Napoléon
      quel est le sens de la vie
      fais mes devoirs de maths
      code-moi un programme en Python
      quelles sont les nouvelles du jour
      où manger une pizza à Lyon
      quel est le meilleur restaurant
      comment faire pousser des tomates
      la distance entre la Terre et la Lune
      chante une chanson
      donne-moi les numéros du loto
      pour qui voter
      mon chat ne mange plus
      azerty qsdf
      blabla
      qui a inventé le téléphone
      qui a inventé la roue
      qui a inventé l'imprimerie
      qui a inventé l'électricité
      Dieu existe-t-il
      que pensez-vous de la politique
      quel âge avez-vous
      qui a découvert l'Amérique
      qui a peint la Joconde
      qui a écrit Les Misérables
      en quelle année est né Victor Hugo
      quelle est la population de l'Inde
      quel est le plus grand pays du monde
      comment faire un gâteau
      écrivez un texte sur les chevaux
      comment s'habiller demain
      je m'appelle Paul
      il fait beau aujourd'hui
      la recette de la ratatouille
      combien coûte un billet pour Rome
      quel ordinateur acheter
      tu aimes la musique`),
    en: lines(`what is the capital of Japan
      what's the weather tomorrow
      who won the game yesterday
      give me a pancake recipe
      write me a poem
      tell me a joke
      translate this text into Spanish
      what is twelve times thirteen
      who is the president
      what movie should I watch tonight
      write a cover letter
      correct my spelling
      summarize this book
      what time is it
      how do I fix a bike
      why is the sky blue
      tell me the story of Napoleon
      what is the meaning of life
      do my math homework
      write a Python program
      what's in the news today
      where can I eat pizza in Lyon
      what is the best restaurant
      how do I grow tomatoes
      the distance between the Earth and the Moon
      sing a song
      give me lottery numbers
      who should I vote for
      my cat won't eat
      qwerty asdf
      who invented the telephone
      who invented the wheel
      who invented the light bulb
      does God exist
      what do you think about politics
      how old are you
      who discovered America
      who painted the Mona Lisa
      when was Shakespeare born
      what is the population of India
      what is the biggest country in the world
      how do I bake a cake
      write a text about horses
      write a story about a cat
      my name is Paul
      it's sunny today
      how much is a ticket to Rome
      which computer should I buy
      do you like music`),
  },
}

// Questions gardées à part : jamais vues à l'entraînement, elles mesurent le
// modèle. [sujet attendu, langue, question]
export const EPREUVE = [
  ['qui', 'fr', 'Vous pouvez m’expliquer ce que c’est, Torix ?'],
  ['qui', 'fr', 'Torix, t’es qui au juste ?'],
  ['qui', 'en', 'So, who exactly is Torix?'],
  ['modele', 'fr', 'Est-ce que vous tournez avec Claude ou avec ChatGPT ?'],
  ['modele', 'fr', 'Votre modèle est fait maison ou pas ?'],
  ['modele', 'en', 'Do you rely on ChatGPT or Claude?'],
  ['chatbot', 'fr', 'Bon, vous êtes un chatbot, quoi.'],
  ['conscience', 'fr', 'Il y a une vraie personne qui me répond ?'],
  ['conscience', 'en', 'Do you actually feel emotions?'],
  ['createur', 'fr', 'C’est qui le créateur de Torix ?'],
  ['createur', 'en', 'Who is the person that created you?'],
  ['licence', 'fr', 'Combien faut-il payer pour avoir une licence Torix ?'],
  ['licence', 'fr', 'Le modèle appartient à qui ?'],
  ['licence', 'fr', 'Je veux utiliser Torix dans ma société, comment faire ?'],
  ['licence', 'en', 'How much does a Torix license cost?'],
  ['donnees', 'fr', 'Vous gardez ce que j’écris ici ?'],
  ['donnees', 'fr', 'Est-ce que mes messages sont revendus ?'],
  ['donnees', 'en', 'Do you store what I write?'],
  ['web4', 'fr', 'Ça veut dire quoi web 4.0 ?'],
  ['web4', 'en', 'Can you explain what Web 4.0 is?'],
  ['services', 'fr', 'Je suis freelance et je cherche une mission'],
  ['services', 'en', 'What kind of services does Torix have?'],
  ['programmes', 'fr', 'Vous faites des formations sur l’intelligence artificielle ?'],
  ['programmes', 'fr', 'Le prix de la masterclass ?'],
  ['programmes', 'en', 'How much is the one-day masterclass?'],
  ['residence', 'fr', 'La résidence coûte combien et c’est où ?'],
  ['residence', 'en', 'Are meals and housing included in the residency?'],
  ['devis', 'fr', 'J’aurais besoin d’un devis pour du design'],
  ['devis', 'en', 'Can I get a quote for UX design?'],
  ['abonnements', 'fr', 'L’abonnement mensuel est à quel prix ?'],
  ['lab', 'fr', 'Comment collaborer avec votre laboratoire ?'],
  ['lab', 'en', 'Do you provide an API for developers?'],
  ['jeux', 'fr', 'Vous savez faire un boss pour mon donjon ?'],
  ['jeux', 'en', 'Could Torix design a boss for my game?'],
  ['assurance', 'fr', 'On m’a cambriolé, Torix peut m’aider avec l’assureur ?'],
  ['assurance', 'en', 'Can Torix help me with an insurance claim?'],
  ['corruption', 'fr', 'Comment Torix peut servir contre la fraude et la corruption ?'],
  ['appareils', 'fr', 'Ça fonctionne sur un téléphone Android ?'],
  ['appareils', 'fr', 'Mon papi a un vieux téléphone à touches'],
  ['appareils', 'en', 'Will it work on my old phone?'],
  ['objets', 'fr', 'Je voudrais garder l’histoire des objets de ma famille'],
  ['manifeste', 'fr', 'Vos principes, ce sont lesquels ?'],
  ['contact', 'fr', 'Je peux écrire à Clément où ?'],
  ['contact', 'en', 'How can I sign up for the waitlist?'],
  ['capacites', 'fr', 'Vous pouvez faire quoi pour moi ?'],
  ['quand', 'fr', 'Ça sort quand, Torix ?'],
  ['quand', 'en', 'When is Torix going to launch?'],
  ['idee', 'fr', 'J’ai une idée de boutique, vous m’aidez à y voir clair ?'],
  ['idee', 'en', 'Could you help me clarify my idea?'],
  ['suite', 'fr', 'Dites-m’en un peu plus'],
  ['merci', 'fr', 'Merci bien !'],
  ['salut', 'fr', 'Bonjour Torix !'],
  ['conseil', 'fr', 'Quel médicament contre le mal de tête ?'],
  ['hors', 'fr', 'Quelle est la capitale de l’Australie ?'],
  ['hors', 'fr', 'Une recette de gâteau au chocolat s’il vous plaît'],
  ['hors', 'fr', 'Qui a inventé l’avion ?'],
  ['hors', 'fr', 'Écris-moi un texte pour l’anniversaire de ma sœur'],
  ['hors', 'fr', 'Combien y a-t-il d’habitants en Chine ?'],
  ['hors', 'en', 'What is the tallest mountain in the world?'],
  ['hors', 'en', 'Write an essay about dogs'],
  ['hors', 'fr', 'Qui a construit la tour Eiffel ?'],
  ['hors', 'fr', 'Comment enlever une tache de vin ?'],
  ['hors', 'fr', 'Quel est le prix du gaz ?'],
  ['hors', 'en', 'Who wrote Harry Potter?'],
  ['hors', 'en', 'How long should I boil an egg?'],
  ['sobre', 'fr', 'Ça marche même sans réseau ?'],
  ['sobre', 'fr', 'Votre IA est polluante ?'],
  ['sobre', 'en', 'Does it run offline?'],
  ['langues', 'fr', 'Vous savez lire les tablettes de Mésopotamie ?'],
  ['equipe', 'fr', 'J’aimerais devenir Torixien'],
  ['equipe', 'en', 'Can I join your team?'],
  ['prix', 'fr', 'Ça coûte combien, tout ça ?'],
  ['francais', 'fr', 'Torix est-il vraiment français ?'],
  ['critique', 'fr', 'Votre réponse est fausse'],
  ['partenaires', 'en', 'Which companies are your partners?'],
]
