const { REST, Routes } = require('discord.js');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// --- CONFIGURAÇÃO DE VARIÁVEIS DE AMBIENTE ---
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID; 
const GUILD_ID = process.env.GUILD_ID; 

if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
    console.error("❌ ERRO: Por favor, verifique se DISCORD_TOKEN, CLIENT_ID e GUILD_ID estão preenchidos corretamente no seu arquivo .env.");
    process.exit(1);
}

// 2. Coleta todos os comandos da pasta 'commands'
const commands = [];
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

for (const file of commandFiles) {
    const filePath = path.join(commandsPath, file);
    try {
        const command = require(`./commands/${file}`);
    
        if ('data' in command && 'execute' in command) {
            commands.push(command.data.toJSON());
        } else {
            console.log(`[AVISO] O comando em ${filePath} está faltando a propriedade "data" ou "execute" obrigatória.`);
        }
    } catch (error) {
        console.error(`[ERRO CRÍTICO] Falha ao carregar o arquivo de comando ${file}:`, error);
    }
}

// 3. Cria uma instância REST e define o Token
const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

// 4. Registra os comandos (Deploy)
(async () => {
    try {
        console.log(`🤖 Iniciado o registro de ${commands.length} comandos de aplicação.`);

        const data = await rest.put(
            Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
            { body: commands },
        );

        console.log(`✅ Sucesso ao recarregar ${data.length} comandos de aplicação.`);
        console.log("Os comandos devem estar visíveis no Discord em breve.");
    } catch (error) {
        console.error('❌ ERRO AO REGISTRAR COMANDOS:', error);
    }
})();