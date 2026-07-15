-- Update existing agent prompts from OpenAI models to Moonshot
UPDATE agent_prompts
SET model = CASE
  WHEN model = 'gpt-4o-mini' THEN 'moonshot-v1-8k'
  WHEN model = 'gpt-4o' THEN 'moonshot-v1-128k'
  ELSE model
END,
updated_at = now()
WHERE model IN ('gpt-4o-mini', 'gpt-4o');
