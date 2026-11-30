-- Curated visitor destinations. Pins are place references, not parking entrances.
begin;

with stops(slug, name, city, latitude, longitude, description, interests, source_url, coordinate_source) as (
  values
    ('day-stop-niederwalddenkmal', 'Niederwalddenkmal', 'Rüdesheim am Rhein', 49.98103, 7.89983,
      'A Rhine valley viewpoint above Rüdesheim. Check the visitor parking information, then continue from the car park on foot.',
      array['roads','photography','nature','culture'], 'https://www.ruedesheim.de/vinotheken/niederwalddenkmal/poi.html', 'https://www.wikidata.org/wiki/Q646012'),
    ('day-stop-kloster-eberbach', 'Kloster Eberbach', 'Eltville am Rhein', 50.04250, 8.04667,
      'A former abbey in a wooded valley. Follow visitor parking signs and check admission hours before making it the main stop.',
      array['culture','photography'], 'https://kloster-eberbach.de/de/anfahrt', 'https://de.wikipedia.org/wiki/Kloster_Eberbach'),
    ('day-stop-burg-eltville', 'Kurfürstliche Burg Eltville', 'Eltville am Rhein', 50.02486, 8.12278,
      'Combine the castle with a walk by the Rhine. Use town parking and check the city page for any construction affecting access.',
      array['culture','photography'], 'https://www.eltville.de/freizeit-tourismus/erleben-entdecken/sehenswuerdigkeiten/eltville/kurfuerstliche-burg/', 'https://en.wikipedia.org/wiki/Eltville_Castle'),
    ('day-stop-schloss-johannisberg', 'Schloss Johannisberg', 'Geisenheim', 49.99972, 7.98389,
      'A hilltop estate overlooking the Rheingau vineyards. Check current visitor access and use designated parking.',
      array['photography','culture'], 'https://schloss-johannisberg.de/besuch-erlebnis/', 'https://de.wikipedia.org/wiki/Schloss_Johannisberg'),
    ('day-stop-schloss-vollrads', 'Schloss Vollrads', 'Oestrich-Winkel', 50.01308, 7.99591,
      'A vineyard estate with a historic courtyard. Check the estate map and visitor information, especially on event days.',
      array['photography','culture'], 'https://www.schlossvollrads.com/', 'https://www.kuladig.de/Objektansicht/P-TB-20110316-0018'),
    ('day-stop-schlosspark-biebrich', 'Schlosspark Biebrich', 'Wiesbaden', 50.03750, 8.23417,
      'A riverside palace and park for a walk at the start or end of a Rhine drive. The pin is near the palace. Use legal parking outside the grounds.',
      array['photography','culture','nature'], 'https://www.schloesser-hessen.de/de/schlosspark-biebrich', 'https://de.wikipedia.org/wiki/Schloss_Biebrich'),
    ('day-stop-neroberg', 'Neroberg', 'Wiesbaden', 50.09861, 8.23056,
      'A hillside viewpoint with a panorama over Wiesbaden. Check access and parking. The funicular from Nerotal is seasonal.',
      array['photography','nature'], 'https://www.wiesbaden.de/kultur/stadtgeschichte/orte-des-historismus_neroberg', 'https://de.wikipedia.org/wiki/Neroberg'),
    ('day-stop-grosser-feldberg', 'Großer Feldberg', 'Schmitten im Taunus', 50.23250, 8.45889,
      'A Taunus summit stop with forest views. Check weather and use the signed car parks. The summit pin is a reference point.',
      array['roads','photography','nature'], 'https://www.taunus.info/poi/grosser-feldberg', 'https://www.wikidata.org/wiki/Q677873'),
    ('day-stop-saalburg', 'Römerkastell Saalburg', 'Bad Homburg vor der Höhe', 50.27109, 8.56715,
      'A Roman fort museum on the Taunus ridge. Check museum hours and follow the visitor parking signs off the B456.',
      array['culture','photography'], 'https://www.saalburgmuseum.de/besuch/zeiten-info-preise/', 'https://karte.naturpark-taunus.de/roemerkastell-saalburg/p/2207/'),
    ('day-stop-hessenpark', 'Freilichtmuseum Hessenpark', 'Neu-Anspach', 50.27549, 8.53170,
      'An open-air museum near Saalburg. Allow a longer visit and confirm the museum schedule and visitor parking.',
      array['culture','photography'], 'https://www.hessenpark.de/besuch/besucherinformationen/', 'https://a.maps.ich-geh-wandern.de/gps-daten/vom-hessenpark-zum-r%C3%B6merkastell-saalburg-taunus'),
    ('day-stop-felsenmeer-lautertal', 'Felsenmeer-Informationszentrum', 'Lautertal (Odenwald)', 49.72152, 8.69400,
      'Use the information centre as the reference for an Odenwald walk. Check parking and path conditions, and continue to the rocks on foot.',
      array['nature','photography'], 'https://verwaltungsportal.hessen.de/behoerde?org_id=L100001_9201084', 'https://www.openstreetmap.org/node/8251647436'),
    ('day-stop-schloss-mespelbrunn', 'Schloss Mespelbrunn', 'Mespelbrunn', 49.90556, 9.30722,
      'A moated castle in a Spessart valley. Check the seasonal visiting information and follow the castle signs to visitor parking.',
      array['roads','culture','photography'], 'https://www.schloss-mespelbrunn.de/anfahrt/', 'https://en.wikipedia.org/wiki/Mespelbrunn_Castle')
)
insert into public.roadbook_venues (
  slug, name, city, country_code, category, access_status, description,
  location, source_label, source_url, verification_status, requirements, published
)
select
  stop.slug, stop.name, stop.city, 'DE', 'scenic_route', 'public_context', stop.description,
  extensions.st_setsrid(extensions.st_makepoint(stop.longitude, stop.latitude), 4326)::extensions.geography,
  'Official visitor information', stop.source_url, 'official_source',
  jsonb_build_object(
    'trip_stop', jsonb_build_object('interests', stop.interests, 'coordinateSource', stop.coordinate_source),
    'disclaimer', 'Visitor destination. The pin is a place reference. Follow posted rules and check current hours, tickets and parking.'
  ),
  true
from stops stop
where not exists (
  select 1
  from public.roadbook_venues existing
  where existing.country_code = 'DE'
    and lower(existing.name) = lower(stop.name)
    and extensions.st_dwithin(
      existing.location,
      extensions.st_setsrid(extensions.st_makepoint(stop.longitude, stop.latitude), 4326)::extensions.geography,
      500
    )
)
on conflict (slug) do nothing;

commit;
