-- ==========================================================
-- TRIGGER INTELIGENTE VOLTIQ 2.0
-- Detecta Sobretensão, Subtensão, Pico de Ar, PCs e Consumo Crítico
-- ==========================================================
USE voltiq_db;

DROP TRIGGER IF EXISTS trg_anomalia_leitura_consumo;

DELIMITER $$
CREATE TRIGGER trg_anomalia_leitura_consumo
AFTER INSERT ON leitura_consumo
FOR EACH ROW
BEGIN
    -- 1. Sobretensão (> 235V)
    IF NEW.tensao_volts > 235 THEN
        INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
        VALUES (
            NEW.id_medidor, NEW.id_shelly, NEW.data_hora,
            CONCAT('Sobretensão crítica detectada: ', ROUND(NEW.tensao_volts, 1), 'V (Consumo: ', ROUND(NEW.consumo_kwh, 1), ' kWh)'),
            'CRÍTICO'
        );

    -- 2. Subtensão (< 215V)
    ELSEIF NEW.tensao_volts < 215 THEN
        INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
        VALUES (
            NEW.id_medidor, NEW.id_shelly, NEW.data_hora,
            CONCAT('Subtensão crítica na rede: ', ROUND(NEW.tensao_volts, 1), 'V (Risco de queda de carga)'),
            'CRÍTICO'
        );

    -- 3. Sobrecarga específica de Ar-Condicionado
    ELSEIF NEW.consumo_ar_kwh >= 75 THEN
        INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
        VALUES (
            NEW.id_medidor, NEW.id_shelly, NEW.data_hora,
            CONCAT('Sobrecarga térmica de Ar-Condicionado: ', ROUND(NEW.consumo_ar_kwh, 1), ' kWh (Total sala: ', ROUND(NEW.consumo_kwh, 1), ' kWh)'),
            'ALTO'
        );

    -- 4. Pico específico de Computadores Ociosos
    ELSEIF NEW.consumo_pcs_kwh >= 70 THEN
        INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
        VALUES (
            NEW.id_medidor, NEW.id_shelly, NEW.data_hora,
            CONCAT('Desperdício elevado em Computadores: ', ROUND(NEW.consumo_pcs_kwh, 1), ' kWh (Total sala: ', ROUND(NEW.consumo_kwh, 1), ' kWh)'),
            'ALTO'
        );

    -- 5. Consumo geral crítico
    ELSEIF NEW.consumo_kwh >= 115 THEN
        INSERT INTO alerta_anomalia (id_medidor, id_shelly, data_hora, descricao_anomalia, nivel_critico)
        VALUES (
            NEW.id_medidor, NEW.id_shelly, NEW.data_hora,
            CONCAT('Consumo crítico acima do padrão diário: ', ROUND(NEW.consumo_kwh, 1), ' kWh (Ar: ', ROUND(NEW.consumo_ar_kwh, 1), ' | PCs: ', ROUND(NEW.consumo_pcs_kwh, 1), ')'),
            'CRÍTICO'
        );
    END IF;
END$$
DELIMITER ;