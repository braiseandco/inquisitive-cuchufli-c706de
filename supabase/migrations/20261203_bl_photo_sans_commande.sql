-- Bouton « Photo du BL » de l'accueil Cuisine : « Je ne sais pas » enregistre la photo sans commande,
-- la routine BL la retrouve en lisant le bon (fichier A-RETROUVER_<horodatage>.jpg)
alter table cmd_bl_photos alter column commande_id drop not null;
