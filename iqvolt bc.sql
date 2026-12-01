-- ==========================================================
-- CRIAÇÃO DO BANCO DE DADOS VOLTIQ 2.0 (12 TABELAS)
-- Suporte a 1 Ano Completo (2026), Ar vs PCs e Soluções
-- ==========================================================
DROP DATABASE IF EXISTS voltiq_db;
CREATE DATABASE voltiq_db;
USE voltiq_db;

CREATE TABLE campus_localidade (
    id_campus INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    endereco VARCHAR(200) NOT NULL,
    cnpj VARCHAR(20) UNIQUE NOT NULL
);

CREATE TABLE setor_ambiente (
    id_setor INT AUTO_INCREMENT PRIMARY KEY,
    id_campus INT NOT NULL,
    nome_bloco VARCHAR(100) NOT NULL,
    capacidade_pessoas INT,
    FOREIGN KEY (id_campus) REFERENCES campus_localidade(id_campus)
);

CREATE TABLE fonte_geracao (
    id_fonte INT AUTO_INCREMENT PRIMARY KEY,
    id_campus INT NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    capacidade_geracao FLOAT,
    FOREIGN KEY (id_campus) REFERENCES campus_localidade(id_campus)
);

CREATE TABLE usuario_gestor (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    id_campus INT NOT NULL,
    nome VARCHAR(100) NOT NULL,
    cargo VARCHAR(50),
    email VARCHAR(100) UNIQUE NOT NULL,
    FOREIGN KEY (id_campus) REFERENCES campus_localidade(id_campus)
);

CREATE TABLE sensor_shelly_pro_3em (
    id_shelly INT AUTO_INCREMENT PRIMARY KEY,
    id_fonte INT NOT NULL,
    mac_address VARCHAR(30) UNIQUE NOT NULL,
    ip_local VARCHAR(45) NOT NULL,
    fases_monitoradas VARCHAR(30) DEFAULT 'Trifásico ABC',
    status_sinal VARCHAR(20) DEFAULT 'ONLINE',
    FOREIGN KEY (id_fonte) REFERENCES fonte_geracao(id_fonte)
);

CREATE TABLE equipamento_critico (
    id_equipamento INT AUTO_INCREMENT PRIMARY KEY,
    id_setor INT NOT NULL,
    tipo_equipamento VARCHAR(100) NOT NULL,
    potencia_watts FLOAT,
    status_operacional VARCHAR(30) DEFAULT 'ATIVO',
    FOREIGN KEY (id_setor) REFERENCES setor_ambiente(id_setor)
);

CREATE TABLE medidor_iot (
    id_medidor INT AUTO_INCREMENT PRIMARY KEY,
    id_setor INT NOT NULL,
    id_shelly INT NOT NULL,
    numero_serie VARCHAR(50) UNIQUE NOT NULL,
    status_operacao VARCHAR(20) DEFAULT 'ATIVO',
    FOREIGN KEY (id_setor) REFERENCES setor_ambiente(id_setor),
    FOREIGN KEY (id_shelly) REFERENCES sensor_shelly_pro_3em(id_shelly)
);

CREATE TABLE tarifa_energia (
    id_tarifa INT AUTO_INCREMENT PRIMARY KEY,
    tipo_bandeira VARCHAR(50) NOT NULL,
    valor_kwh FLOAT NOT NULL,
    horario_pico BOOLEAN
);

CREATE TABLE leitura_consumo (
    id_leitura INT AUTO_INCREMENT PRIMARY KEY,
    id_medidor INT NOT NULL,
    id_shelly INT NOT NULL,
    id_tarifa INT NOT NULL,
    data_hora DATETIME NOT NULL,
    consumo_kwh FLOAT NOT NULL,
    consumo_ar_kwh FLOAT NOT NULL DEFAULT 0,
    consumo_pcs_kwh FLOAT NOT NULL DEFAULT 0,
    tensao_volts FLOAT NOT NULL,
    FOREIGN KEY (id_medidor) REFERENCES medidor_iot(id_medidor),
    FOREIGN KEY (id_shelly) REFERENCES sensor_shelly_pro_3em(id_shelly),
    FOREIGN KEY (id_tarifa) REFERENCES tarifa_energia(id_tarifa),
    INDEX idx_leitura_data (data_hora),
    INDEX idx_leitura_medidor_data (id_medidor, data_hora)
);

CREATE TABLE alerta_anomalia (
    id_alerta INT AUTO_INCREMENT PRIMARY KEY,
    id_medidor INT NOT NULL,
    id_shelly INT NOT NULL,
    data_hora DATETIME NOT NULL,
    descricao_anomalia VARCHAR(255),
    nivel_critico VARCHAR(50),
    FOREIGN KEY (id_medidor) REFERENCES medidor_iot(id_medidor),
    FOREIGN KEY (id_shelly) REFERENCES sensor_shelly_pro_3em(id_shelly)
);

CREATE TABLE log_corte_programado (
    id_corte INT AUTO_INCREMENT PRIMARY KEY,
    horario_corte VARCHAR(20) NOT NULL,
    data_execucao DATETIME NOT NULL,
    salas_afetadas INT NOT NULL,
    economia_estimada_kwh DECIMAL(10,2) NOT NULL,
    modo_execucao VARCHAR(50) NOT NULL,
    observacao VARCHAR(255)
);

CREATE TABLE solucao_energetica (
    id_solucao INT AUTO_INCREMENT PRIMARY KEY,
    categoria_problema VARCHAR(80) NOT NULL,
    diagnostico VARCHAR(200) NOT NULL,
    acao_recomendada VARCHAR(255) NOT NULL,
    economia_estimada VARCHAR(60) NOT NULL,
    prioridade VARCHAR(20) NOT NULL
);