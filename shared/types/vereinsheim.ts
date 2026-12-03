/** Angemeldete Person im Vereinsheim */
export interface VereinsheimIch {
  id: string
  first_name: string | null
  last_name: string | null
  email: string | null
  benutzername: string | null
  /** Profilbild (Datei-ID in Directus) */
  avatar: string | null
  /** Tour gemacht oder abgelehnt (null = wird noch vorgeschlagen) */
  tour_erledigt_am: string | null
  /** Popup „Vereinsheim aufs Handy“ gesehen (null = kommt nach der Tour) */
  app_hinweis_am: string | null
  /** Bankverbindung für Erstattungen aus der Kasse (wird beim Einreichen vorausgefüllt) */
  kontoinhaber_in: string | null
  iban: string | null
  /** hat die Policy `Vorstand` (Mitglieder, Anträge, Post; von der Kasse nur den Kontostand) */
  vorstand: boolean
  /** hat die Policy `Kasse` (zusätzlich zur Rolle): alle Auslagen, Kassenbuch, Konto, Projekte */
  kasse: boolean
  /** eigener Online-Banking-Zugang laut Bank-Dienst (nur mit Kasse) – dessen S-pushTAN-App gibt frei */
  bank_zugang: { schluessel: string, name: string, eingerichtet: boolean } | null
}
