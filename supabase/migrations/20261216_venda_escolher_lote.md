Migração `venda_escolher_lote` (aplicada no Supabase em 2026-12-16): `_registrar_venda_core` aceita `lote_id` opcional em cada item.
O lote escolhido é usado primeiro; se faltar saldo, o resto sai do lote mais antigo (PEPS), como antes. Sem `lote_id` = comportamento antigo.
