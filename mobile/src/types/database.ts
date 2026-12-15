// Types TypeScript alignés sur le schéma Supabase V2
// Généré manuellement — tenir synchronisé avec les migrations

export type ObjectStatus = 'owned' | 'stored' | 'loaned' | 'for_sale' | 'sold' | 'given' | 'lost'
export type DraftStatus = 'uploading' | 'pending' | 'confirmed' | 'rejected' | 'expired'
export type MessageRole = 'user' | 'assistant' | 'tool_call' | 'tool_result'
export type ProposalStatus = 'pending' | 'confirmed' | 'rejected'

export interface Profile {
  id: string
  display_name: string | null
  avatar_url: string | null
  /** Photo de profil choisie par l'utilisateur, chemin dans object-images. */
  avatar_path: string | null
  plan: 'free' | 'premium' | 'pro'
  /** Compte d'administration : donne accès aux instruments de mesure. */
  is_admin: boolean
  pro_since: string | null
  pro_expires_at: string | null
  pro_invoice_ref: string | null
  pro_company: string | null
  /** Origine du palier payant : 'web' (Stripe, site), 'app' (stores), null (offert, sur facture ou ancien). */
  plan_source?: 'web' | 'app' | null
  /** Statut Stripe de l'abonnement du site (active, past_due, canceled…). */
  subscription_status?: string | null
  /** Profil choisi sur le site (web/lib/personas.ts). */
  persona?: string | null
  /** Onboarding (src/features/onboarding) : usage déclaré, métier, métier écrit à la main. */
  usage?: 'perso' | 'creatif' | 'business' | null
  metier?: string | null
  metier_autre?: string | null
  /**
   * Moment où l'onboarding a été terminé ou passé ; null = jamais présenté.
   * Absent (undefined) tant que la base n'a pas la colonne.
   */
  onboarding_completed_at?: string | null
  created_at: string
  updated_at: string
}

export interface Drawer {
  id: string
  user_id: string
  name: string
  created_at: string
  updated_at: string
}

export interface Collection {
  id: string
  user_id: string
  drawer_id: string
  name: string
  description: string | null
  location: string | null
  cover_image_path: string | null
  emoji: string
  icon_color: string
  /** Horodatage d'épinglage ; null si la collection n'est pas épinglée. */
  pinned_at: string | null
  created_at: string
  updated_at: string
  /**
   * Dernière activité : la collection elle-même OU l'un de ses objets.
   * Calculée à la lecture par `list_collections_with_counts`, absente
   * d'un SELECT direct sur la table.
   */
  last_activity_at?: string | null
}

export interface ValueSource {
  site: string
  price: number
  url?: string | null
  title?: string
}

/** Sous-niveau de rangement à l'intérieur d'une collection. */
export interface ObjectGroup {
  id: string
  user_id: string
  collection_id: string
  name: string
  position: number
  created_at: string
  updated_at: string
}

export interface TiroirObject {
  id: string
  user_id: string
  collection_id: string | null
  /** Groupe au sein de la collection ; détaché automatiquement au déplacement. */
  group_id: string | null
  title: string
  description: string | null
  status: ObjectStatus
  location_note: string | null
  attributes: Record<string, string | number | boolean | null>
  /**
   * Nombre d'exemplaires identiques décrits par cette fiche.
   *
   * Tous les montants ci-dessous restent UNITAIRES : le total d'un lot est
   * toujours dérivé (valeur × quantity), jamais stocké. Voir `lotTotal()`.
   */
  quantity: number
  created_at: string
  updated_at: string
  // Valeur marchande
  market_value: number | null
  user_value: number | null
  value_currency: string
  value_estimated_at: string | null
  value_sources: {
    sources: ValueSource[]
    confidence: 'low' | 'medium' | 'high'
    value_min?: number
    value_max?: number
    summary?: string
    ai_value?: number  // valeur originale IA avant override utilisateur
  } | null
  // Prix de vente / caution
  sale_price: number | null
  /**
   * Prix négocié pour le lot entier. NULL = pas de remise, le total se
   * dérive de sale_price × quantity. Seule exception à la règle des
   * montants unitaires, et elle est explicite.
   */
  sale_price_lot: number | null
  deposit_amount: number | null
  // Prix d'achat
  purchase_price: number | null
  purchase_currency: string
  purchase_date: string | null
  // Assurance
  insured: boolean
  insurance_type: string | null
  insurance_coverage: number | null
  insurance_policy_ref: string | null
  insurance_provider: string | null
  insurance_expires_at: string | null
}

export interface ObjectInsurance {
  id: string
  object_id: string
  user_id: string
  label: string | null
  price: number | null
  billing_period: 'monthly' | 'yearly'
  coverage: number | null
  date: string | null // échéance du contrat (optionnelle)
  position: number
  created_at: string
  updated_at: string
}

export interface ObjectImage {
  id: string
  object_id: string
  user_id: string
  storage_path: string
  /** Copie haute définition pour le zoom ; le fichier peut manquer. */
  zoom_path?: string | null
  mime_type: string
  size_bytes: number | null
  position: number
  is_cover: boolean
  /**
   * Image produite par l'IA à partir d'une description, pas photographiée.
   * L'application porte des champs d'assurance et des liens de partage :
   * une image de synthèse prise pour une pièce réelle serait une pièce
   * fausse. Elle doit donc rester identifiable partout où elle s'affiche.
   */
  is_illustration: boolean
  /**
   * Quart de tour horaire appliqué à l'affichage (0, 90, 180, 270), choisi
   * depuis la vue détail. Le fichier reste l'original. Absent tant que la
   * migration n'est pas passée : lire avec `photoRotation()`.
   */
  rotation?: PhotoRotation | null
  created_at: string
}

export type PhotoRotation = 0 | 90 | 180 | 270

export interface AiDraft {
  id: string
  user_id: string
  conversation_id: string | null
  proposed_data: DraftProposedData
  status: DraftStatus
  confirmed_object_id: string | null
  confirmed_at: string | null
  expires_at: string
  created_at: string
  updated_at: string
}

export interface DraftProposedData {
  title?: string
  description?: string
  status?: ObjectStatus
  location_note?: string
  attributes?: Record<string, string | number | boolean | null>
}

export interface AiDraftImage {
  id: string
  draft_id: string
  user_id: string
  storage_path: string
  /** Copie haute définition pour le zoom ; le fichier peut manquer. */
  zoom_path?: string | null
  mime_type: string
  size_bytes: number | null
  position: number
  created_at: string
}

// Résultat de search_objects RPC
export interface SearchResult {
  id: string
  title: string
  description: string | null
  location_note: string | null
  status: ObjectStatus
  collection_id: string | null
  attributes: Record<string, string | number | boolean | null>
  rank: number
}
