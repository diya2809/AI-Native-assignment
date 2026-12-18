-- Demo accounts and documents so reviewers can test sharing immediately.
-- Every account's password is demo1234. Idempotent: safe to re-run.

insert into public.users (id, email, name, password_hash) values
  ('76252165-1976-433d-8632-552c1ea16fe3', 'alice@ajaia.test', 'Alice Rivera',
   'scrypt$16384$8$1$JuJIFibbbrNkmJUdZGnNtw==$ysfyl2kN5JzFJg27bazeWgWg1WTwsoiY0tjyOj3E+4G2aIvdoJt60zTX6qDPGTpm/oEPk97+Gg9QrWhUFHedqA=='),
  ('0b519dfb-533e-4e54-94cd-e4024cb338e5', 'bob@ajaia.test', 'Bob Chen',
   'scrypt$16384$8$1$JuJIFibbbrNkmJUdZGnNtw==$ysfyl2kN5JzFJg27bazeWgWg1WTwsoiY0tjyOj3E+4G2aIvdoJt60zTX6qDPGTpm/oEPk97+Gg9QrWhUFHedqA=='),
  ('80a4e6c6-7924-4864-a555-3ec5afbd73c9', 'carol@ajaia.test', 'Carol Okafor',
   'scrypt$16384$8$1$JuJIFibbbrNkmJUdZGnNtw==$ysfyl2kN5JzFJg27bazeWgWg1WTwsoiY0tjyOj3E+4G2aIvdoJt60zTX6qDPGTpm/oEPk97+Gg9QrWhUFHedqA==')
on conflict (id) do nothing;

insert into public.documents (id, owner_id, title, content) values
  ('8c46f22b-0582-43ff-992f-e4bc1cdbc554', '76252165-1976-433d-8632-552c1ea16fe3', 'Q1 launch plan',
   '{"type":"doc","content":[
     {"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Q1 launch plan"}]},
     {"type":"paragraph","content":[{"type":"text","text":"Owned by Alice and shared with "},{"type":"text","marks":[{"type":"bold"}],"text":"Bob as an editor"},{"type":"text","text":". Log in as Bob to edit it, or as Carol to confirm she cannot see it."}]},
     {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Goals"}]},
     {"type":"bulletList","content":[
       {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Ship the editor beta to two teams"}]}]},
       {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","marks":[{"type":"italic"}],"text":"Collect feedback weekly"}]}]}
     ]},
     {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Milestones"}]},
     {"type":"orderedList","attrs":{"start":1},"content":[
       {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","marks":[{"type":"underline"}],"text":"Internal dogfood"}]}]},
       {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Team rollout"}]}]}
     ]}
   ]}'::jsonb),
  ('394a8323-de62-415f-b13c-2deb14dcbc2b', '0b519dfb-533e-4e54-94cd-e4024cb338e5', 'Design review notes',
   '{"type":"doc","content":[
     {"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Design review notes"}]},
     {"type":"paragraph","content":[{"type":"text","text":"Owned by Bob and shared with Alice as a "},{"type":"text","marks":[{"type":"bold"}],"text":"viewer"},{"type":"text","text":": she can read it but not change it."}]}
   ]}'::jsonb)
on conflict (id) do nothing;

insert into public.document_shares (document_id, user_id, role) values
  ('8c46f22b-0582-43ff-992f-e4bc1cdbc554', '0b519dfb-533e-4e54-94cd-e4024cb338e5', 'editor'),
  ('394a8323-de62-415f-b13c-2deb14dcbc2b', '76252165-1976-433d-8632-552c1ea16fe3', 'viewer')
on conflict (document_id, user_id) do nothing;
