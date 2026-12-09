-- SomeDaisy update 039: a place on an idea
--
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- It needs nothing turned on first, and does not depend on the other updates.
--
-- What it is for: an idea can say where it is. "Park Güell" is not only a name on a list, it is
-- somewhere on a map. The place is looked up once, when it is added, and kept as a name and two
-- numbers. Everything the app later does with it (a line on the card, "Open in Maps", how far it
-- is from another idea) is worked out on the device from what is kept here.
--
-- What it adds:
--   * place on ideas: where the idea is, or nothing. It looks like this:
--       { "name": "Park Güell", "area": "Gràcia, Barcelona, Spain",
--         "lat": 41.4145, "lng": 2.1527, "source": "search" }
--     "name" is what shows on cards, and the person can change it. "area" is one line saying
--     roughly where, and can be empty or left out. "source" says how the place was set: found
--     by search, a pin dropped on the map, or read from a pasted map link.
--   * A rule that the place is shaped that way, with a latitude from -90 to 90 and a longitude
--     from -180 to 180, so one the app cannot show is never saved.
--   * places on lists: whether the form for an idea on this list shows the place box. It starts
--     empty, and empty means the list follows its kind: "Things to do" (a list that gives dates)
--     shows the box, and a checklist or just a list does not. Any member of the group can turn
--     it on or off, the same as the link and the note (update 015).
--
-- It is the place of an idea, never of a person. Nothing here holds where anyone is.
--
-- An idea has one place or none. A place is not a link: an idea can have both. An idea that is
-- marked as done keeps its place. One that is deleted loses it with everything else, and that
-- goes for something the group did and then deleted too (update 027 removes the idea itself).
--
-- Who may save one: whoever may change the idea, which is any member of its group. Nothing
-- about that changes here.
--
-- Turning the box off on a list only changes what the app offers. Nothing is removed: an idea
-- that already has a place keeps it.
--
-- A copy of the app from before this update leaves both alone: it shows no places, and saving
-- an idea there does not take its place away.

-- ---------- A place on an idea ----------

alter table public.ideas add column if not exists place jsonb;

-- Whether a place is shaped the way the app writes it. Each number is only read as a number
-- once it is known to be one, so a place with words where a number goes is refused by the rule
-- below and not by an error of its own.
create or replace function public.idea_place_ok(p_place jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(p_place) = 'object'
    and length(p_place::text) <= 600
    and jsonb_typeof(p_place -> 'name') = 'string'
    and length(btrim(p_place ->> 'name')) between 1 and 120
    and case
          when p_place -> 'area' is null then true
          when jsonb_typeof(p_place -> 'area') = 'string' then length(p_place ->> 'area') <= 160
          else false
        end
    and case
          when jsonb_typeof(p_place -> 'lat') = 'number' then (p_place ->> 'lat')::numeric between -90 and 90
          else false
        end
    and case
          when jsonb_typeof(p_place -> 'lng') = 'number' then (p_place ->> 'lng')::numeric between -180 and 180
          else false
        end
    and case
          when jsonb_typeof(p_place -> 'source') = 'string' then (p_place ->> 'source') in ('search', 'pin', 'link')
          else false
        end,
    false);
$$;

alter table public.ideas drop constraint if exists ideas_place_check;
alter table public.ideas add constraint ideas_place_check check (place is null or public.idea_place_ok(place));

-- ---------- Whether a list's form shows the place box ----------

-- No "not null" and no starting value, on purpose: empty means the list follows its kind.
alter table public.lists add column if not exists places boolean;
