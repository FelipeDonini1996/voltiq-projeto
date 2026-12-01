USE voltiq_db;

-- =========================================================================
-- QUERY 4: TESTE DE SUBTENSÃO / QUEDA DE ENERGIA (< 215V)
-- O que este teste prova na apresentação:
-- 1. Mesmo com consumo dentro da faixa moderada (375.00 kWh), uma tensão de
--    206.5 V fica abaixo do mínimo seguro (215V a 235V).
-- 2. Indica queda de tensão na rede (sobrecarga ou falha na concessionária),
--    forçando compressores do ar-condicionado e fontes dos PCs.
-- 3. A Trigger 'trg_anomalia_leitura_consumo' detecta a subtensão na hora
--    e grava o alerta automaticamente em 'alerta_anomalia'.
-- =========================================================================
INSERT INTO leitura_consumo (id_medidor, id_shelly, id_tarifa, data_hora, consumo_kwh, tensao_volts)
VALUES (1, 1, 1, NOW(), 375.00, 206.5);

-- Conferência rápida do alerta gerado (selecione apenas estas linhas se quiser ver no Workbench)
SELECT id_alerta, id_medidor, data_hora, nivel_critico, descricao_anomalia
FROM alerta_anomalia
ORDER BY id_alerta DESC
LIMIT 3;