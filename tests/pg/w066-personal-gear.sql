-- Disposable cluster only. No authorisation is derived from client-supplied 'made'.
begin;
do $$
declare
 owner_id uuid:=vvr.resolve_player('7116301','Gear A');
 stranger uuid:=vvr.resolve_player('7116302','Gear B');
 good text:='{"version":1,"inventory":[{"id":"sun-boots","slot":"boots","set":"sun","perk":"hero","level":30,"upgrade":7}],"saga":{"box":{"hunt":{"target":"sun","made":["sun-boots"]}}}}';
 changed text:=(good::jsonb||'{"stage":2}')::text;
 bad text:=(good::jsonb||'{"inventory":[]}')::text;
 request uuid:=gen_random_uuid();
begin
 assert not has_function_privilege('service_role','vvr.seal_gear_snapshot(uuid,integer,uuid,text)','execute');
 assert not has_function_privilege('authenticated','public.vvr_snapshot_store_guarded(uuid,integer,uuid,text)','execute');
 assert not has_function_privilege('anon','public.vvr_snapshot_store_guarded(uuid,integer,uuid,text)','execute');
 assert not has_table_privilege('service_role','vvr.personal_gear_guard','UPDATE');
 assert vvr.seal_gear_snapshot(owner_id,0,gen_random_uuid(),good)=1;
 begin
  perform public.vvr_snapshot_store_guarded(stranger,0,gen_random_uuid(),good);
  raise exception 'stolen item accepted';
 exception when unique_violation then assert sqlerrm='personal_gear_unverified'; end;
 begin
  perform public.vvr_snapshot_store(owner_id,1,gen_random_uuid(),changed);
  raise exception 'legacy writer accepted';
 exception when unique_violation then assert sqlerrm='personal_gear_legacy_writer'; end;
 begin
  perform public.vvr_snapshot_store_guarded(owner_id,1,gen_random_uuid(),bad);
  raise exception 'receipt without item accepted';
 exception when invalid_parameter_value then assert sqlerrm='invalid_personal_receipt'; end;
 assert public.vvr_snapshot_store_guarded(owner_id,1,request,changed)=2;
 assert public.vvr_snapshot_store_guarded(owner_id,1,request,changed)=2;
 begin
  perform public.vvr_snapshot_store(owner_id,2,gen_random_uuid(),'{"version":1}');
  raise exception 'receipt and item both disappeared';
 exception when unique_violation then assert sqlerrm='personal_gear_legacy_writer'; end;
 assert (public.vvr_snapshot_read(owner_id,false)->>'raw')=changed;
 assert (public.vvr_snapshot_read(owner_id,true)->>'raw')=good;
end $$;
rollback;
