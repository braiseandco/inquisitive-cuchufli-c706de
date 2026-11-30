-- Relance BL : commande livrée depuis 2 jours sans BL (ni photo en attente, ni BL mail, ni réception)
alter table cmd_commandes add column if not exists bl_demande_le timestamptz;

create or replace function bl_a_demander()
returns table (id uuid, numero text, date_commande timestamptz, date_livraison date,
               fournisseur text, email text, email_cc text, numero_client text)
language sql stable as $$
  select c.id, c.numero, c.date_commande, c.date_livraison,
         f.nom, f.email, f.email_cc, f.numero_client
  from cmd_commandes c join cmd_fournisseurs f on f.id = c.fournisseur_id
  where c.statut in ('envoyee', 'confirmee')
    and c.date_livraison between current_date - 10 and current_date - 2
    and c.bl_demande_le is null
    and c.bl_json is null
    and coalesce(f.email, '') <> ''
    -- photo pas encore lue par la routine : elle peut porter ce BL
    and not exists (select 1 from cmd_bl_photos b where b.commande_id = c.id and b.traite_at is null)
    -- BL déjà reçu par mail autour de la date (Blason, YesFood, Mericq…)
    and not exists (select 1 from cmd_factures d where d.fournisseur_id = c.fournisseur_id and d.type = 'bl'
                    and d.date_facture between c.date_livraison - 3 and c.date_livraison + 3)
  order by f.nom, c.date_livraison;
$$;

grant execute on function bl_a_demander() to anon, authenticated, service_role;
