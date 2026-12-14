-- Mur vidéo de la page Actualités du site Webador (www.braiseandco-biganos.fr/actualites).
-- Date plancher : les Reels du 30/11 au 04/12/2026 annoncent le tirage « JE TENTE », terminé (pas renouvelé).
create or replace function public.site_derniers_reels(n int default 6)
returns table(quand timestamptz, video text, couverture text, titre text)
language sql stable security definer set search_path = public as $$
  select d.quand, d.video, d.couverture, d.titre from (
    select distinct on (p.medias[1]) p.quand, p.medias[1] as video, p.medias[2] as couverture,
           split_part(p.legende, E'\n', 1) as titre
    from social_scheduled_posts p
    where p.type = 'reel_rappel' and p.etat in ('publie','a_publier','en_cours')
      and p.quand <= now() and p.quand >= timestamptz '2026-12-05 00:00+01'
      and p.medias[1] like '%.mp4' and p.medias[2] like '%.jpg'
    order by p.medias[1], p.quand desc
  ) d order by d.quand desc limit least(greatest(n, 1), 12);
$$;
revoke all on function public.site_derniers_reels(int) from public;
grant execute on function public.site_derniers_reels(int) to anon, authenticated;
