-- template_video/template_image dejaron de derivarse de un guion (script_scenes) o de un
-- JSON de headline/subtext: ahora el modelo (kimi-k2.6) escribe la pieza como una
-- composición HTML/CSS+GSAP y el motor de HyperFrames la renderiza a MP4
-- (lib/video-providers/hyperframes-render.ts). Para template_video el render ocurre
-- después, en pollVideoGenerations (el worker), así que el HTML tiene que quedar guardado
-- en la fila — igual que audio_mood en la 031.
--
-- Nullable a propósito: post/video_script/avatar_video/generative_clip no usan esta columna
-- (siguen con script_scenes/body), así que las filas viejas y esos formatos quedan en NULL.

ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS composition_html text;
