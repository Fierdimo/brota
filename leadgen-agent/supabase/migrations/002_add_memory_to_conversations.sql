-- Migration: Agregar columna memory a conversations para RAG del bot de ventas.
-- Ejecutar en Supabase SQL Editor.

-- Agregar columna memory (JSONB) a conversations
ALTER TABLE public.conversations ADD COLUMN memory jsonb;

-- Poblar valores vacíos donde sea NULL
UPDATE public.conversations SET memory = '{}' WHERE memory IS NULL;

-- Ahora sí, NOT NULL con default
ALTER TABLE public.conversations ALTER COLUMN memory SET DEFAULT '{}';
ALTER TABLE public.conversations ALTER COLUMN memory SET NOT NULL;

-- Limpiar conversaciones viejas
DELETE FROM messages;
DELETE FROM conversations;
