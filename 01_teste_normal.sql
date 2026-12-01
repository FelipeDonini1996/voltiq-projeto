USE voltiq_db;

-- =========================================================================
-- QUERY 1: TESTE DE LEITURA NORMAL (SEM ANOMALIA)
-- O que este teste prova na apresentação:
-- 1. Consumo de 342.50 kWh está abaixo do limite de alerta (>= 450 kWh).
-- 2. Tensão de 221.0 V está dentro da faixa segura (215V a 235V).
-- 3. A Trigger 'trg_anomalia_leitura_consumo' é acionada no INSERT, mas
--    NÃO gera registro em 'alerta_anomalia' (evita falso positivo).
-- =========================================================================
INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, tensao_volts)
VALUES (1, 1, 1, NOW(), 342.50, 221.0);

-- Conferência da leitura inserida (selecione apenas estas linhas para rodar)
SELECT id_leitura, id_medidor, data_hora, consumo_kwh, tensao_volts
FROM leitura_consumo
ORDER BY id_leitura DESC
LIMIT 3;