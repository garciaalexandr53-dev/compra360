REVOKE INSERT ON TABLE public.leads_whitepaper FROM anon, authenticated;
GRANT INSERT (nome, email, whatsapp, empresa, perfil) ON public.leads_whitepaper TO anon, authenticated;
ALTER POLICY "Qualquer pessoa registra interesse" ON public.leads_whitepaper
  WITH CHECK (
    char_length(btrim(nome)) BETWEEN 2 AND 120
    AND char_length(email) BETWEEN 3 AND 200
    AND email = btrim(email)
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND (whatsapp IS NULL OR char_length(whatsapp) <= 30)
    AND (empresa IS NULL OR char_length(empresa) <= 160)
    AND perfil IS NOT NULL
    AND perfil IN ('investidor', 'supermercado', 'fornecedor', 'outro')
  );
DROP POLICY "Public read email-assets" ON storage.objects;
CREATE POLICY "Admins list email-assets" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'email-assets' AND (select public.is_admin()));
DROP POLICY "Public read logoatualizada" ON storage.objects;
CREATE POLICY "Admins list logoatualizada" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'logoatualizada' AND (select public.is_admin()));