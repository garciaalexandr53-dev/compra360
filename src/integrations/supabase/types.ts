export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      admin_contatos: {
        Row: {
          admin_id: string
          canal: string
          created_at: string
          id: string
          motivo: string
          observacao: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          canal: string
          created_at?: string
          id?: string
          motivo: string
          observacao?: string | null
          user_id: string
        }
        Update: {
          admin_id?: string
          canal?: string
          created_at?: string
          id?: string
          motivo?: string
          observacao?: string | null
          user_id?: string
        }
        Relationships: []
      }
      catalogo_mestre: {
        Row: {
          ativo: boolean
          categoria: string | null
          created_at: string
          ean: string | null
          embalagem: string | null
          fator_embalagem: number
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number
          id?: string
          nome: string
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number
          id?: string
          nome?: string
        }
        Relationships: []
      }
      catalogo_mestre_log: {
        Row: {
          acao: string
          alterado_em: string
          alterado_por: string | null
          catalogo_mestre_id: string | null
          dados_antes: Json | null
          dados_depois: Json | null
          id: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          alterado_em?: string
          alterado_por?: string | null
          catalogo_mestre_id?: string | null
          dados_antes?: Json | null
          dados_depois?: Json | null
          id?: string
        }
        Update: {
          acao?: string
          alterado_em?: string
          alterado_por?: string | null
          catalogo_mestre_id?: string | null
          dados_antes?: Json | null
          dados_depois?: Json | null
          id?: string
        }
        Relationships: []
      }
      categorias: {
        Row: {
          created_at: string
          id: string
          nome: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          user_id?: string | null
        }
        Relationships: []
      }
      conferencia_itens: {
        Row: {
          conferencia_id: string
          divergencia_preco: boolean
          divergencia_qtd: boolean
          embalagem: string | null
          id: string
          preco_cotado: number | null
          preco_nf: number | null
          produto_nome: string
          quantidade_pedida: number
          quantidade_recebida: number
        }
        ComputedFields: never
        Insert: {
          conferencia_id: string
          divergencia_preco?: boolean
          divergencia_qtd?: boolean
          embalagem?: string | null
          id?: string
          preco_cotado?: number | null
          preco_nf?: number | null
          produto_nome: string
          quantidade_pedida?: number
          quantidade_recebida?: number
        }
        Update: {
          conferencia_id?: string
          divergencia_preco?: boolean
          divergencia_qtd?: boolean
          embalagem?: string | null
          id?: string
          preco_cotado?: number | null
          preco_nf?: number | null
          produto_nome?: string
          quantidade_pedida?: number
          quantidade_recebida?: number
        }
        Relationships: [
          {
            foreignKeyName: "conferencia_itens_conferencia_id_fkey"
            columns: ["conferencia_id"]
            isOneToOne: false
            referencedRelation: "conferencias"
            referencedColumns: ["id"]
          },
        ]
      }
      conferencias: {
        Row: {
          conferido_por: string
          created_at: string
          id: string
          observacoes: string | null
          pedido_id: string
        }
        ComputedFields: never
        Insert: {
          conferido_por?: string
          created_at?: string
          id?: string
          observacoes?: string | null
          pedido_id: string
        }
        Update: {
          conferido_por?: string
          created_at?: string
          id?: string
          observacoes?: string | null
          pedido_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conferencias_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_economias: {
        Row: {
          calculada_em: string
          cobertura: string
          cotacao_id: string
          custo_medio: number | null
          economia: number | null
          finalizacao_id: string
          finalizada_at: string
          id: string
          itens_comparados: number
          itens_sem_media: number
          loja_id: string | null
          medias: NonNullable<Json>
          metodologia_versao: number
          motivo: string
          motivo_substituicao: string | null
          origem: string
          pedidos_assinatura: string
          pedidos_enviados: number
          pedidos_ids: string[]
          pedidos_sem_itens: number
          percentual: number | null
          situacao: string
          substituida_em: string | null
          total_comparado: number | null
          total_enviado: number
          user_id: string | null
          vigente: boolean
        }
        ComputedFields: never
        Insert: {
          calculada_em?: string
          cobertura: string
          cotacao_id: string
          custo_medio?: number | null
          economia?: number | null
          finalizacao_id?: string
          finalizada_at: string
          id?: string
          itens_comparados?: number
          itens_sem_media?: number
          loja_id?: string | null
          medias?: NonNullable<Json>
          metodologia_versao?: number
          motivo?: string
          motivo_substituicao?: string | null
          origem?: string
          pedidos_assinatura?: string
          pedidos_enviados?: number
          pedidos_ids?: string[]
          pedidos_sem_itens?: number
          percentual?: number | null
          situacao: string
          substituida_em?: string | null
          total_comparado?: number | null
          total_enviado?: number
          user_id?: string | null
          vigente?: boolean
        }
        Update: {
          calculada_em?: string
          cobertura?: string
          cotacao_id?: string
          custo_medio?: number | null
          economia?: number | null
          finalizacao_id?: string
          finalizada_at?: string
          id?: string
          itens_comparados?: number
          itens_sem_media?: number
          loja_id?: string | null
          medias?: NonNullable<Json>
          metodologia_versao?: number
          motivo?: string
          motivo_substituicao?: string | null
          origem?: string
          pedidos_assinatura?: string
          pedidos_enviados?: number
          pedidos_ids?: string[]
          pedidos_sem_itens?: number
          percentual?: number | null
          situacao?: string
          substituida_em?: string | null
          total_comparado?: number | null
          total_enviado?: number
          user_id?: string | null
          vigente?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_economias_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_fornecedores: {
        Row: {
          cotacao_id: string
          created_at: string
          enviado_em: string | null
          fornecedor_id: string
          id: string
          status_envio: Database["public"]["Enums"]["envio_status"]
          ultima_atualizacao_status: string | null
          visualizado_em: string | null
        }
        ComputedFields: never
        Insert: {
          cotacao_id: string
          created_at?: string
          enviado_em?: string | null
          fornecedor_id: string
          id?: string
          status_envio?: Database["public"]["Enums"]["envio_status"]
          ultima_atualizacao_status?: string | null
          visualizado_em?: string | null
        }
        Update: {
          cotacao_id?: string
          created_at?: string
          enviado_em?: string | null
          fornecedor_id?: string
          id?: string
          status_envio?: Database["public"]["Enums"]["envio_status"]
          ultima_atualizacao_status?: string | null
          visualizado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_fornecedores_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_fornecedores_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_produtos: {
        Row: {
          catalogo_mestre_id: string | null
          cotacao_id: string
          ean: string | null
          fator_embalagem: number
          id: string
          nome: string
          produto_id: string | null
          quantidade: number | null
          tipo_embalagem: string | null
        }
        ComputedFields: never
        Insert: {
          catalogo_mestre_id?: string | null
          cotacao_id: string
          ean?: string | null
          fator_embalagem?: number
          id?: string
          nome: string
          produto_id?: string | null
          quantidade?: number | null
          tipo_embalagem?: string | null
        }
        Update: {
          catalogo_mestre_id?: string | null
          cotacao_id?: string
          ean?: string | null
          fator_embalagem?: number
          id?: string
          nome?: string
          produto_id?: string | null
          quantidade?: number | null
          tipo_embalagem?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_produtos_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_produtos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacoes: {
        Row: {
          created_at: string
          created_by: string | null
          finalizada_at: string | null
          id: string
          loja_id: string | null
          nome: string
          prazo_resposta: string | null
          reaberta_em: string | null
          status: Database["public"]["Enums"]["cotacao_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          finalizada_at?: string | null
          id?: string
          loja_id?: string | null
          nome: string
          prazo_resposta?: string | null
          reaberta_em?: string | null
          status?: Database["public"]["Enums"]["cotacao_status"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          finalizada_at?: string | null
          id?: string
          loja_id?: string | null
          nome?: string
          prazo_resposta?: string | null
          reaberta_em?: string | null
          status?: Database["public"]["Enums"]["cotacao_status"]
        }
        Relationships: [
          {
            foreignKeyName: "cotacoes_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      formatos_planilha: {
        Row: {
          assinatura: string
          created_at: string
          escopo: string
          id: string
          loja_id: string
          mapeamento: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assinatura: string
          created_at?: string
          escopo: string
          id?: string
          loja_id: string
          mapeamento?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          assinatura?: string
          created_at?: string
          escopo?: string
          id?: string
          loja_id?: string
          mapeamento?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formatos_planilha_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedor_acessos: {
        Row: {
          codigo: string
          confirmado_em: string | null
          created_at: string
          expira_em: string
          finalidade: string
          fone_key: string
          fornecedor_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          confirmado_em?: string | null
          created_at?: string
          expira_em?: string
          finalidade?: string
          fone_key: string
          fornecedor_id: string
          id?: string
        }
        Update: {
          codigo?: string
          confirmado_em?: string | null
          created_at?: string
          expira_em?: string
          finalidade?: string
          fone_key?: string
          fornecedor_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedor_acessos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedor_cidades_atendidas: {
        Row: {
          cidade: string
          cidade_norm: string
          created_at: string
          fornecedor_id: string
          id: string
          uf: string | null
        }
        ComputedFields: never
        Insert: {
          cidade: string
          cidade_norm: string
          created_at?: string
          fornecedor_id: string
          id?: string
          uf?: string | null
        }
        Update: {
          cidade?: string
          cidade_norm?: string
          created_at?: string
          fornecedor_id?: string
          id?: string
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fornecedor_cidades_atendidas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedor_lojas: {
        Row: {
          created_at: string
          fornecedor_id: string
          id: string
          loja_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fornecedor_id: string
          id?: string
          loja_id: string
        }
        Update: {
          created_at?: string
          fornecedor_id?: string
          id?: string
          loja_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fornecedor_lojas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedor_lojas_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          cnpj: string | null
          consentimento_recusas: number
          consentimento_rede: string
          consentimento_tentativas_skip: number
          consentimento_ultima_pergunta: string | null
          convite_loja_id: string | null
          created_at: string
          email: string | null
          id: string
          nome: string
          observacoes: string | null
          origem_cadastro: string
          pasta: string[] | null
          pedido_minimo: number | null
          prazo_pagamento: string | null
          razao_social: string | null
          representante: string | null
          telefone: string | null
          tipo_fornecedor: string | null
          token: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cnpj?: string | null
          consentimento_recusas?: number
          consentimento_rede?: string
          consentimento_tentativas_skip?: number
          consentimento_ultima_pergunta?: string | null
          convite_loja_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          origem_cadastro?: string
          pasta?: string[] | null
          pedido_minimo?: number | null
          prazo_pagamento?: string | null
          razao_social?: string | null
          representante?: string | null
          telefone?: string | null
          tipo_fornecedor?: string | null
          token?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          cnpj?: string | null
          consentimento_recusas?: number
          consentimento_rede?: string
          consentimento_tentativas_skip?: number
          consentimento_ultima_pergunta?: string | null
          convite_loja_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          origem_cadastro?: string
          pasta?: string[] | null
          pedido_minimo?: number | null
          prazo_pagamento?: string | null
          razao_social?: string | null
          representante?: string | null
          telefone?: string | null
          tipo_fornecedor?: string | null
          token?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_convite_loja_id_fkey"
            columns: ["convite_loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_envios: {
        Row: {
          acao: Database["public"]["Enums"]["envio_acao"]
          cotacao_id: string
          created_at: string
          executado_por: string | null
          fornecedor_id: string
          id: string
          metadata: Json | null
          origem: Database["public"]["Enums"]["envio_origem"]
          status: Database["public"]["Enums"]["envio_status"]
        }
        ComputedFields: never
        Insert: {
          acao: Database["public"]["Enums"]["envio_acao"]
          cotacao_id: string
          created_at?: string
          executado_por?: string | null
          fornecedor_id: string
          id?: string
          metadata?: Json | null
          origem?: Database["public"]["Enums"]["envio_origem"]
          status: Database["public"]["Enums"]["envio_status"]
        }
        Update: {
          acao?: Database["public"]["Enums"]["envio_acao"]
          cotacao_id?: string
          created_at?: string
          executado_por?: string | null
          fornecedor_id?: string
          id?: string
          metadata?: Json | null
          origem?: Database["public"]["Enums"]["envio_origem"]
          status?: Database["public"]["Enums"]["envio_status"]
        }
        Relationships: [
          {
            foreignKeyName: "historico_envios_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_envios_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      itens_faltantes: {
        Row: {
          catalogo_mestre_id: string | null
          created_at: string
          ean: string | null
          embalagem: string | null
          fator_embalagem: number | null
          id: string
          importado: boolean
          loja_id: string | null
          nome: string
          observacao: string | null
          quantidade: number | null
          registrado_por: string | null
        }
        ComputedFields: never
        Insert: {
          catalogo_mestre_id?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number | null
          id?: string
          importado?: boolean
          loja_id?: string | null
          nome: string
          observacao?: string | null
          quantidade?: number | null
          registrado_por?: string | null
        }
        Update: {
          catalogo_mestre_id?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number | null
          id?: string
          importado?: boolean
          loja_id?: string | null
          nome?: string
          observacao?: string | null
          quantidade?: number | null
          registrado_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "itens_faltantes_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      leads_whitepaper: {
        Row: {
          created_at: string
          email: string
          empresa: string | null
          id: string
          nome: string
          perfil: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          empresa?: string | null
          id?: string
          nome: string
          perfil?: string | null
          whatsapp?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          empresa?: string | null
          id?: string
          nome?: string
          perfil?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      lojas: {
        Row: {
          ativo: boolean
          bairro: string | null
          cep: string | null
          cidade: string | null
          cnpj: string | null
          created_at: string
          endereco: string | null
          id: string
          inscricao_estadual: string | null
          nome: string
          nome_fantasia: string | null
          numero: string | null
          razao_social: string | null
          telefone: string | null
          uf: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          inscricao_estadual?: string | null
          nome: string
          nome_fantasia?: string | null
          numero?: string | null
          razao_social?: string | null
          telefone?: string | null
          uf?: string | null
          user_id?: string | null
        }
        Update: {
          ativo?: boolean
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          created_at?: string
          endereco?: string | null
          id?: string
          inscricao_estadual?: string | null
          nome?: string
          nome_fantasia?: string | null
          numero?: string | null
          razao_social?: string | null
          telefone?: string | null
          uf?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      pagamentos_manuais: {
        Row: {
          ciclo: string
          created_at: string
          id: string
          metodo: string
          observacao: string | null
          periodo_fim: string
          periodo_inicio: string
          plan_id: string
          registrado_por: string | null
          subscription_id: string | null
          user_id: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          ciclo: string
          created_at?: string
          id?: string
          metodo: string
          observacao?: string | null
          periodo_fim: string
          periodo_inicio: string
          plan_id: string
          registrado_por?: string | null
          subscription_id?: string | null
          user_id: string
          valor?: number | null
        }
        Update: {
          ciclo?: string
          created_at?: string
          id?: string
          metodo?: string
          observacao?: string | null
          periodo_fim?: string
          periodo_inicio?: string
          plan_id?: string
          registrado_por?: string | null
          subscription_id?: string | null
          user_id?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_manuais_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_manuais_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos: {
        Row: {
          condicoes: Json | null
          cotacao_id: string
          created_at: string
          created_by: string | null
          enviado_at: string | null
          fornecedor_id: string
          id: string
          itens: Json | null
          loja_id: string | null
          numero: number
          status: Database["public"]["Enums"]["pedido_status"]
          total: number | null
          versao: number
        }
        ComputedFields: never
        Insert: {
          condicoes?: Json | null
          cotacao_id: string
          created_at?: string
          created_by?: string | null
          enviado_at?: string | null
          fornecedor_id: string
          id?: string
          itens?: Json | null
          loja_id?: string | null
          numero?: number
          status?: Database["public"]["Enums"]["pedido_status"]
          total?: number | null
          versao?: number
        }
        Update: {
          condicoes?: Json | null
          cotacao_id?: string
          created_at?: string
          created_by?: string | null
          enviado_at?: string | null
          fornecedor_id?: string
          id?: string
          itens?: Json | null
          loja_id?: string | null
          numero?: number
          status?: Database["public"]["Enums"]["pedido_status"]
          total?: number | null
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_loja_id_fkey"
            columns: ["loja_id"]
            isOneToOne: false
            referencedRelation: "lojas"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          features: NonNullable<Json>
          id: string
          max_cotacoes_simultaneas: number
          max_fornecedores: number
          max_lojas: number
          max_produtos: number
          name: string
          price_monthly: number
          stripe_price_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name: string
          features?: NonNullable<Json>
          id?: string
          max_cotacoes_simultaneas?: number
          max_fornecedores?: number
          max_lojas?: number
          max_produtos?: number
          name: string
          price_monthly?: number
          stripe_price_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          features?: NonNullable<Json>
          id?: string
          max_cotacoes_simultaneas?: number
          max_fornecedores?: number
          max_lojas?: number
          max_produtos?: number
          name?: string
          price_monthly?: number
          stripe_price_id?: string | null
        }
        Relationships: []
      }
      precos: {
        Row: {
          cotacao_produto_id: string
          fornecedor_id: string
          id: string
          preco: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cotacao_produto_id: string
          fornecedor_id: string
          id?: string
          preco?: number | null
          updated_at?: string
        }
        Update: {
          cotacao_produto_id?: string
          fornecedor_id?: string
          id?: string
          preco?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "precos_cotacao_produto_id_fkey"
            columns: ["cotacao_produto_id"]
            isOneToOne: false
            referencedRelation: "cotacao_produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "precos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          ativo: boolean
          categoria_id: string | null
          created_at: string
          ean: string | null
          embalagem: string | null
          fator_embalagem: number
          id: string
          nome: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria_id?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number
          id?: string
          nome: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          ativo?: boolean
          categoria_id?: string | null
          created_at?: string
          ean?: string | null
          embalagem?: string | null
          fator_embalagem?: number
          id?: string
          nome?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          nome: string | null
          updated_at: string
          user_id: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          nome?: string | null
          updated_at?: string
          user_id: string
          whatsapp?: string | null
        }
        Update: {
          created_at?: string
          nome?: string | null
          updated_at?: string
          user_id?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          canceled_at: string | null
          ciclo: string | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          metodo_pagamento: string | null
          observacao: string | null
          origem: string
          plan_id: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
          valor_pago: number | null
        }
        ComputedFields: never
        Insert: {
          canceled_at?: string | null
          ciclo?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          metodo_pagamento?: string | null
          observacao?: string | null
          origem?: string
          plan_id: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
          valor_pago?: number | null
        }
        Update: {
          canceled_at?: string | null
          ciclo?: string | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          metodo_pagamento?: string | null
          observacao?: string | null
          origem?: string
          plan_id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
          valor_pago?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      trial_controls: {
        Row: {
          cnpj: string | null
          created_at: string
          device_fingerprint: string | null
          id: string
          phone: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cnpj?: string | null
          created_at?: string
          device_fingerprint?: string | null
          id?: string
          phone?: string | null
          user_id: string
        }
        Update: {
          cnpj?: string | null
          created_at?: string
          device_fingerprint?: string | null
          id?: string
          phone?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _economia_centavos: { Args: { v: number }; Returns: number }
      _economia_chave: { Args: { v: string }; Returns: string }
      _economia_num: { Args: { j: Json }; Returns: number }
      _fornecedor_convocacoes: {
        Args: Record<PropertyKey, never>
        Returns: {
          fornecedor_id: string
          horas: number
          loja_id: string
          respondeu: boolean
        }[]
      }
      _registrar_economia_cotacao: {
        Args: { _cotacao_id: string }
        Returns: string
      }
      _trava_finalizada_aceita_marcacao_tardia: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      _trava_finalizada_recusar: {
        Args: { _o_que: string }
        Returns: undefined
      }
      admin_activate_all_produtos: {
        Args: { _user_id: string }
        Returns: number
      }
      admin_confirmar_parceiro: {
        Args: { _fornecedor_id: string }
        Returns: Json
      }
      admin_email_stats: {
        Args: { _end?: string; _start?: string; _template?: string }
        Returns: Json
      }
      admin_email_template_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          template_name: string
        }[]
      }
      admin_get_cliente_detalhes: { Args: { _user_id: string }; Returns: Json }
      admin_get_contatos_cliente: {
        Args: { _limit?: number; _user_id: string }
        Returns: {
          canal: string
          created_at: string
          id: string
          motivo: string
          observacao: string
        }[]
      }
      admin_get_fornecedor_detalhes: {
        Args: { _fornecedor_id: string }
        Returns: Json
      }
      admin_get_ultimos_contatos: {
        Args: Record<PropertyKey, never>
        Returns: {
          canal: string
          created_at: string
          user_id: string
        }[]
      }
      admin_global_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_list_assinaturas_manuais: {
        Args: Record<PropertyKey, never>
        Returns: {
          ciclo: string
          current_period_end: string
          dias_restantes: number
          email: string
          metodo_pagamento: string
          plan_name: string
          status: string
          ultimo_pagamento_at: string
          user_id: string
          valor_pago: number
          whatsapp: string
        }[]
      }
      admin_list_candidatos_catalogo: {
        Args: Record<PropertyKey, never>
        Returns: {
          ean: string
          embalagem: string
          fator_embalagem: number
          nome: string
          ocorrencias: number
          origens: string[]
          ultimo_em: string
        }[]
      }
      admin_list_clientes: {
        Args: Record<PropertyKey, never>
        Returns: {
          cnpj: string
          created_at: string
          email: string
          loja_principal: string
          nome_contato: string
          plan_name: string
          plan_status: string
          total_cotacoes: number
          total_fornecedores: number
          total_lojas: number
          total_pedidos: number
          total_produtos: number
          total_produtos_inativos: number
          trial_end: string
          ultima_cotacao_at: string
          user_id: string
          whatsapp: string
        }[]
      }
      admin_list_consentimentos: {
        Args: {
          _limit?: number
          _offset?: number
          _search?: string
          _status?: string
        }
        Returns: {
          cadastros: number
          cidades: string[]
          clientes: number
          cnpj: string
          consentimento_recusas: number
          consentimento_rede: string
          consentimento_ultima_pergunta: string
          created_at: string
          email: string
          id: string
          lojas_vinculadas: number
          nome: string
          origem_cadastro: string
          pasta: string[]
          representante: string
          telefone: string
          tipo_fornecedor: string
          total_count: number
          total_geral: number
          total_nao: number
          total_pendente: number
          total_sim: number
        }[]
      }
      admin_list_contatos: {
        Args: {
          _canal?: string
          _limit?: number
          _motivo?: string
          _offset?: number
          _search?: string
          _user_id?: string
        }
        Returns: {
          canal: string
          cliente_email: string
          cliente_nome: string
          created_at: string
          id: string
          motivo: string
          observacao: string
          total_count: number
          user_id: string
        }[]
      }
      admin_list_duplicados: {
        Args: { _limit?: number; _offset?: number; _search?: string }
        Returns: {
          cidade: string
          cliente_empresa: string
          cliente_nome: string
          created_at: string
          email: string
          grupo_key: string
          grupo_tipo: string
          id: string
          lojas_vinculadas: number
          mestre_sugerido: boolean
          nome: string
          origem_cadastro: string
          representante: string
          telefone: string
          tipo_fornecedor: string
          total_count: number
          total_grupos: number
          total_relacionamentos: number
          uf: string
          user_id: string
        }[]
      }
      admin_list_email_logs: {
        Args: {
          _end?: string
          _limit?: number
          _offset?: number
          _start?: string
          _status?: string
          _template?: string
        }
        Returns: {
          created_at: string
          error_message: string
          id: string
          message_id: string
          metadata: Json
          recipient_email: string
          status: string
          template_name: string
          total_count: number
        }[]
      }
      admin_list_fornecedores: {
        Args: {
          _filtro?: string
          _limit?: number
          _offset?: number
          _search?: string
        }
        Returns: {
          cidade: string
          cliente_email: string
          cliente_empresa: string
          cliente_nome: string
          created_at: string
          duplicado: boolean
          email: string
          id: string
          lojas_vinculadas: number
          nome: string
          origem_cadastro: string
          pasta: string[]
          pedido_minimo: number
          prazo_pagamento: string
          representante: string
          telefone: string
          tipo_fornecedor: string
          total_count: number
          uf: string
          user_id: string
        }[]
      }
      admin_list_lojas_clientes: {
        Args: { _search?: string }
        Returns: {
          cidade: string
          cliente_email: string
          cliente_nome: string
          loja_id: string
          loja_nome: string
          total_fornecedores: number
          uf: string
          user_id: string
        }[]
      }
      admin_list_pagamentos_manuais: {
        Args: { _user_id: string }
        Returns: {
          ciclo: string
          created_at: string
          id: string
          metodo: string
          observacao: string
          periodo_fim: string
          periodo_inicio: string
          plan_name: string
          valor: number
        }[]
      }
      admin_list_rede_fornecedores: {
        Args: {
          _cidade?: string
          _limit?: number
          _offset?: number
          _search?: string
          _somente_rede?: boolean
          _tipo?: string
          _uf?: string
        }
        Returns: {
          cadastros: number
          cidades: string[]
          clientes: number
          clientes_nomes: string[]
          consentimento_rede: string
          created_at: string
          email: string
          id: string
          lojas_vinculadas: number
          na_rede: boolean
          nome: string
          origem_cadastro: string
          pasta: string[]
          pedido_minimo: number
          prazo_pagamento: string
          representante: string
          telefone: string
          tipo_fornecedor: string
          total_count: number
        }[]
      }
      admin_list_solicitacoes_acesso: {
        Args: { _dias?: number; _limit?: number }
        Returns: {
          cnpj: string
          codigo: string
          confirmado_em: string
          created_at: string
          expira_em: string
          finalidade: string
          fornecedor_id: string
          id: string
          nome: string
          representante: string
          telefone: string
          token: string
        }[]
      }
      admin_rede_filtros: {
        Args: Record<PropertyKey, never>
        Returns: {
          cidade: string
          fornecedores: number
          uf: string
        }[]
      }
      admin_registrar_contato: {
        Args: {
          _canal: string
          _motivo: string
          _observacao?: string
          _user_id: string
        }
        Returns: string
      }
      admin_registrar_pagamento_manual: {
        Args: {
          _ciclo: string
          _metodo?: string
          _observacao?: string
          _plan_name: string
          _user_id: string
          _valor?: number
          _vencimento?: string
        }
        Returns: Json
      }
      admin_set_user_plan: {
        Args: { _plan_name: string; _user_id: string }
        Returns: Json
      }
      admin_unificar_fornecedor: {
        Args: { _mestre_id: string; _sobressalente_ids: string[] }
        Returns: Json
      }
      admin_update_fornecedor: {
        Args: {
          _cidades?: Json
          _cnpj?: string
          _consentimento_rede?: string
          _email?: string
          _fornecedor_id: string
          _nome: string
          _observacoes?: string
          _pasta?: string[]
          _pedido_minimo?: number
          _prazo_pagamento?: string
          _razao_social?: string
          _representante?: string
          _telefone?: string
          _tipo_fornecedor?: string
        }
        Returns: Json
      }
      admin_update_loja: {
        Args: {
          _bairro?: string
          _cep?: string
          _cidade?: string
          _endereco?: string
          _loja_id: string
          _numero?: string
          _uf?: string
        }
        Returns: undefined
      }
      admin_vincular_fornecedores_loja: {
        Args: { _fornecedor_ids: string[]; _loja_id: string }
        Returns: Json
      }
      cadastrar_fornecedor_parceiro:
        | {
            Args: {
              _cidades?: Json
              _cnpj?: string
              _nome: string
              _pastas?: string[]
              _representante: string
              _telefone: string
              _tipo?: string
            }
            Returns: Json
          }
        | {
            Args: {
              _cidades?: Json
              _cnpj?: string
              _convite_loja?: string
              _nome: string
              _pastas?: string[]
              _pedido_minimo?: number
              _prazo_pagamento?: string
              _representante: string
              _telefone: string
              _tipo?: string
            }
            Returns: Json
          }
      calcular_economia_cotacao: {
        Args: { _cotacao_id: string }
        Returns: {
          cobertura: string
          custo_medio: number
          economia: number
          itens_comparados: number
          itens_sem_media: number
          medias: Json
          pedidos_assinatura: string
          pedidos_enviados: number
          pedidos_ids: string[]
          pedidos_sem_itens: number
          percentual: number
          situacao: string
          total_comparado: number
          total_enviado: number
        }[]
      }
      checar_cnpj_duplicado: {
        Args: { _cnpj: string; _token: string }
        Returns: boolean
      }
      check_trial_eligibility: {
        Args: { _cnpj?: string; _fingerprint?: string; _phone?: string }
        Returns: Json
      }
      copiar_fornecedores_para_loja: {
        Args: { _fornecedor_ids: string[]; _loja_id: string }
        Returns: number
      }
      desvincular_parceiro_empresa: { Args: { _token: string }; Returns: Json }
      enviar_pedido: {
        Args: {
          _atualizado?: boolean
          _base_enviado_at?: string
          _base_status?: string
          _condicoes: Json
          _cotacao_id: string
          _fornecedor_id: string
          _itens: Json
          _itens_mudaram?: boolean
          _loja_id?: string
          _pedido_id?: string
          _preparar?: boolean
          _total: number
        }
        Returns: Json
      }
      finalizar_cotacao: {
        Args: {
          _cotacao_id: string
          _marcar_pedidos_enviados?: boolean
          _nome?: string
        }
        Returns: Json
      }
      fornecedor_cnpj_key: { Args: { _cnpj: string }; Returns: string }
      fornecedor_fone_key: { Args: { _telefone: string }; Returns: string }
      fornecedor_grupo_ids: {
        Args: { _id: string }
        Returns: {
          id: string
        }[]
      }
      fornecedor_mesma_entidade: {
        Args: { _ca: string; _cb: string; _fa: string; _fb: string }
        Returns: boolean
      }
      gerar_codigo_acesso_parceiro: {
        Args: { _finalidade: string; _fone: string; _fornecedor_id: string }
        Returns: string
      }
      get_cotacao_status_for_supplier: {
        Args: { _loja_id?: string; _token: string }
        Returns: {
          cotacao_id: string
          loja_id: string
          loja_nome: string
          prazo_resposta: string
          status: string
        }[]
      }
      get_desempenho_fornecedores_loja: {
        Args: { _loja_id: string }
        Returns: {
          fornecedor_id: string
          tempo_medio_horas: number
          total_cotacoes: number
          total_respondidas: number
        }[]
      }
      get_historico_precos_loja: {
        Args: { _loja_id: string }
        Returns: {
          amostras: number
          chave: string
          media: number
          ultima_data: string
          ultimo_fornecedor: string
          ultimo_preco: number
        }[]
      }
      get_itens_enviados_publico: {
        Args: { _loja_id: string; _since: string }
        Returns: {
          created_at: string
          id: string
          importado: boolean
          nome: string
          observacao: string
          quantidade: number
          registrado_por: string
        }[]
      }
      get_loja_owner: { Args: { _loja_id: string }; Returns: string }
      get_lojas_public: {
        Args: { _loja_id?: string }
        Returns: {
          id: string
          nome: string
        }[]
      }
      get_parceiro_dados: { Args: { _token: string }; Returns: Json }
      get_pedido_itens_publico: {
        Args: { _loja_id: string; _pedido_id: string }
        Returns: {
          cotacao_produto_id: string
          embalagem: string
          fator_embalagem: number
          preco: number
          produto_nome: string
          quantidade: number
        }[]
      }
      get_pedidos_conferencia_publico: {
        Args: { _loja_id: string }
        Returns: {
          created_at: string
          fornecedor_id: string
          fornecedor_nome: string
          id: string
          loja_id: string
          numero: number
          total: number
        }[]
      }
      get_produtos_for_loja: {
        Args: {
          _limit?: number
          _loja_id: string
          _offset?: number
          _search?: string
        }
        Returns: {
          categoria_nome: string
          embalagem: string
          fator_embalagem: number
          nome: string
          total_count: number
        }[]
      }
      get_supplier_cotacao_produtos: {
        Args: { _cotacao_id: string; _token: string }
        Returns: {
          fator_embalagem: number
          id: string
          preco_referencia: number
          produto_ean: string
          produto_embalagem: string
          produto_nome: string
          quantidade: number
          referencia_fonte: string
        }[]
      }
      get_supplier_existing_prices: {
        Args: { _cp_ids: string[]; _token: string }
        Returns: {
          cotacao_produto_id: string
          preco: number
        }[]
      }
      get_supplier_id_from_token: { Args: { _token: string }; Returns: string }
      get_supplier_info: {
        Args: { _token: string }
        Returns: {
          id: string
          nome: string
        }[]
      }
      get_supplier_onboarding_state: {
        Args: { _cotacao_id?: string; _token: string }
        Returns: {
          cidade_loja: string
          cidades: Json
          cnpj_atual: string
          participa_rede: boolean
          pasta: string[]
          pedir_cidades: boolean
          pedir_cnpj: boolean
          pedir_consentimento: boolean
          pedir_pasta: boolean
          permite_skip: boolean
          tipo_fornecedor: string
          uf_loja: string
        }[]
      }
      get_ultima_compra_item: {
        Args: {
          _catalogo_mestre_id?: string
          _ean?: string
          _loja_id: string
          _nome?: string
        }
        Returns: {
          fator_embalagem: number
          pedido_em: string
          quantidade: number
          tipo_embalagem: string
        }[]
      }
      get_user_plan: { Args: { _user_id?: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_buyer: { Args: Record<PropertyKey, never>; Returns: boolean }
      loja_exists: { Args: { _loja_id: string }; Returns: boolean }
      marcar_cotacao_visualizada: {
        Args: { _cotacao_id: string; _token: string }
        Returns: boolean
      }
      norm_cidade: { Args: { _v: string }; Returns: string }
      pedido_is_enviado: { Args: { _pedido_id: string }; Returns: boolean }
      pedido_owner: { Args: { _pedido_id: string }; Returns: string }
      produto_belongs_to_loja_owner: {
        Args: { _user_id: string }
        Returns: boolean
      }
      registrar_envio_fornecedor: {
        Args: {
          _acao: Database["public"]["Enums"]["envio_acao"]
          _cotacao_id: string
          _fornecedor_id: string
          _metadata?: Json
          _origem?: Database["public"]["Enums"]["envio_origem"]
          _status: Database["public"]["Enums"]["envio_status"]
        }
        Returns: string
      }
      registrar_skip_cnpj: { Args: { _token: string }; Returns: boolean }
      resolver_loja_por_codigo: { Args: { _codigo: string }; Returns: string }
      salvar_dados_fornecedor: {
        Args: {
          _cidades?: Json
          _cnpj?: string
          _consentimento?: string
          _pasta?: string[]
          _razao_social?: string
          _token: string
        }
        Returns: boolean
      }
      salvar_parceiro_dados: {
        Args: {
          _cidades?: Json
          _consentimento?: string
          _nome: string
          _pastas?: string[]
          _pedido_minimo?: number
          _prazo_pagamento?: string
          _representante: string
          _tipo?: string
          _token: string
        }
        Returns: Json
      }
      search_produtos_funcionario: {
        Args: { _limit?: number; _loja_id: string; _termo: string }
        Returns: {
          ean: string
          embalagem: string
          fator_embalagem: number
          fonte: string
          id: string
          nome: string
        }[]
      }
      search_produtos_hibrido: {
        Args: { _limit?: number; _termo: string }
        Returns: {
          ean: string
          embalagem: string
          fator_embalagem: number
          fonte: string
          id: string
          nome: string
        }[]
      }
      solicitar_acesso_parceiro: { Args: { _telefone: string }; Returns: Json }
      sugerir_fornecedores_por_cidade: {
        Args: { _loja_id: string }
        Returns: {
          id: string
          nome: string
          pasta: string[]
          pedido_minimo: number
          prazo_pagamento: string
          representante: string
          telefone: string
          tempo_medio_horas: number
          tipo_fornecedor: string
          total_cotacoes: number
          total_respondidas: number
        }[]
      }
      whatsapp_parceiro_existe: {
        Args: { _cnpj?: string; _telefone: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user"
      cotacao_status: "ativa" | "finalizada" | "cancelada"
      envio_acao: "envio_inicial" | "reenvio" | "atualizacao_status"
      envio_origem: "manual" | "automatica"
      envio_status: "pendente" | "enviado" | "entregue" | "falhou"
      pedido_status: "rascunho" | "enviado" | "confirmado" | "recebido"
      subscription_status: "active" | "past_due" | "canceled" | "trialing"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      cotacao_status: ["ativa", "finalizada", "cancelada"],
      envio_acao: ["envio_inicial", "reenvio", "atualizacao_status"],
      envio_origem: ["manual", "automatica"],
      envio_status: ["pendente", "enviado", "entregue", "falhou"],
      pedido_status: ["rascunho", "enviado", "confirmado", "recebido"],
      subscription_status: ["active", "past_due", "canceled", "trialing"],
    },
  },
} as const
