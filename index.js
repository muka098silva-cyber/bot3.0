// Importações de bibliotecas
const { Client, GatewayIntentBits, Collection, ChannelType, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, InteractionType, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const fs = require('fs');
const path = require('path');
require('dotenv').config(); // Carrega as variáveis de ambiente do .env

// --- Configuração do Servidor Webhook (Express) ---
const express = require('express');
const app = express();
const WEBHOOK_PORT = 3000; 
app.use(express.json()); 
// ---------------------------------------------------

// Configuração do Cliente Discord
const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
    ] 
});

client.commands = new Collection();

// --- Funções de Ajuda para Manipulação de Arquivos JSON ---
const getJSONPath = (file) => path.join(__dirname, file);

const loadJSON = (file) => {
    const filePath = getJSONPath(file);
    try {
        if (!fs.existsSync(filePath)) {
            fs.writeFileSync(filePath, '{}', 'utf8');
            return {};
        }
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
        console.error(`Erro ao carregar ou analisar ${file}:`, error.message);
        return {};
    }
};

const saveJSON = (file, data) => {
    const filePath = getJSONPath(file);
    try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 4));
    } catch (error) {
        console.error(`Erro ao salvar ${file}:`, error.message);
    }
};

// 1. CARREGAR COMANDOS DE BARRA
const commandsPath = path.join(__dirname, 'commands');
try {
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        client.commands.set(command.data.name, command);
    }
} catch (error) {
    console.error('❌ ERRO ao carregar comandos: Verifique se a pasta "commands" existe na raiz do projeto.', error);
}


// 2. LÓGICA DE INTERAÇÃO (Comandos, Botões e MODALS)
client.on('interactionCreate', async interaction => {
    
    // --- Lógica de Comandos de Barra (Dispara Modals) ---
    if (interaction.isCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (!command) return;

        // --- HANDLER PARA O COMANDO /DM (DM COM EMBED) ---
        if (interaction.commandName === 'dm') {
            await interaction.deferReply({ ephemeral: true });

            if (interaction.user.id !== process.env.ADMIN_ID) {
                return interaction.editReply('❌ Você não tem permissão para usar este comando.');
            }

            const targetUser = interaction.options.getUser('usuario');
            const message = interaction.options.getString('mensagem');

            if (!targetUser || !message) {
                return interaction.editReply('❌ Uso incorreto. Certifique-se de fornecer o usuário e a mensagem.');
            }

            try {
                // Cria o Embed para a mensagem direta
                const dmEmbed = new EmbedBuilder()
                    .setColor('#3498DB') // Azul
                    .setTitle('📢 Mensagem do Administrador/Equipe')
                    .setDescription(message)
                    .setFooter({ text: interaction.guild.name })
                    .setTimestamp();
                    
                await targetUser.send({ embeds: [dmEmbed] });
                
                return interaction.editReply(`✅ Mensagem enviada para **${targetUser.tag}** com sucesso.`);
            } catch (error) {
                console.error(`Erro ao enviar DM para ${targetUser.tag}:`, error);
                return interaction.editReply(`❌ Não foi possível enviar a mensagem. O usuário pode ter DMs bloqueadas ou ser um bot.`);
            }
        }
        // --- FIM DO HANDLER /DM ---


        try {
            await command.execute(interaction, client); 
        } catch (error) {
            console.error(`Erro na execução do comando /${interaction.commandName}:`, error);
            const content = 'Houve um erro ao executar este comando! Verifique o console.';
            if (interaction.deferred || interaction.replied) {
                await interaction.editReply({ content, ephemeral: true });
            } else {
                 await interaction.reply({ content, ephemeral: true });
            }
        }
    }
    
    // --- Lógica de Submissão de Modal ---
    if (interaction.type === InteractionType.ModalSubmit) {
        
        // 2a. Processamento do Modal de Configuração (/configbot)
        if (interaction.customId === 'modalConfigBot') {
            await interaction.deferReply({ ephemeral: true });
            const canalVendasId = interaction.fields.getTextInputValue('inputCanalVendas');
            const categoriaCheckoutId = interaction.fields.getTextInputValue('inputCategoriaCheckout');
            const canalLogId = interaction.fields.getTextInputValue('inputCanalLog');
            const canalFeedbackId = interaction.fields.getTextInputValue('inputCanalFeedback');
            const chavePix = interaction.fields.getTextInputValue('inputChavePix'); 
            
            // Validação simples
            if (canalVendasId.length < 18 || categoriaCheckoutId.length < 18 || chavePix.length < 5) {
                 return interaction.editReply('❌ IDs ou Chave PIX inválidos. Preencha todos os campos corretamente.');
            }

            // Salvando no config.json
            const config = loadJSON('config.json');
            config.canal_vendas_id = canalVendasId;
            config.categoria_checkout_id = categoriaCheckoutId;
            config.canal_log_id = canalLogId;
            config.canal_feedback_id = canalFeedbackId;
            config.chave_pix = chavePix; 
            saveJSON('config.json', config);
            
            // Resposta usando EmbedBuilder
            const successEmbed = new EmbedBuilder()
                .setColor('#00FF00')
                .setTitle('✅ Configuração Salva com Sucesso')
                .setDescription('O bot foi configurado para **PIX MANUAL**. Um administrador deverá aprovar a entrega.')
                .addFields(
                    { name: 'Canal de Vendas (ID)', value: `\`${canalVendasId}\``, inline: false },
                    { name: 'Categoria Checkout (ID)', value: `\`${categoriaCheckoutId}\``, inline: false },
                    { name: 'Chave PIX (Para Pagamento)', value: `\`${chavePix}\``, inline: false },
                )
                .setFooter({ text: 'Use /addproduto para começar a vender.' })
                .setTimestamp();

            return interaction.editReply({ embeds: [successEmbed] });
        }
        
        // 2b. Processamento do Modal de Adicionar Produto (/addproduto)
        if (interaction.customId === 'modalAddProduto') {
            await interaction.deferReply({ ephemeral: true });
            const nome = interaction.fields.getTextInputValue('inputNome');
            const precoStr = interaction.fields.getTextInputValue('inputPreco').replace(',', '.');
            const descricao = interaction.fields.getTextInputValue('inputDescricao'); // Opcional
            const detalheServico = interaction.fields.getTextInputValue('inputEstoque'); 
            const bannerUrl = interaction.fields.getTextInputValue('inputBanner');
            
            // Validação básica do Preço
            const preco = parseFloat(precoStr);

            if (isNaN(preco) || preco <= 0) {
                 return interaction.editReply('❌ Preço inválido. Use um formato numérico (Ex: 9.99).');
            }

            const config = loadJSON('config.json');
            const canalVendasId = config.canal_vendas_id;

            if (!canalVendasId) {
                return interaction.editReply('❌ O canal de vendas não está configurado. Use `/configbot` primeiro.');
            }

            const produtoId = Date.now().toString();

            // Cria o objeto do produto
            const produto = {
                nome,
                preco: preco.toFixed(2),
                descricao,
                estoque: detalheServico, 
                bannerUrl,
                id: produtoId
            };

            // Salva o produto no produtos.json
            const produtos = loadJSON('produtos.json');
            produtos[produtoId] = produto;
            saveJSON('produtos.json', produtos);

            // Cria o Embed de Exibição
            const produtoEmbed = new EmbedBuilder()
                .setColor('#3498DB')
                .setTitle(nome)
                .setDescription(descricao || 'Produto/serviço sem descrição detalhada.')
                .addFields(
                    { name: '💰 Preço', value: `R$ ${preco.toFixed(2)}`, inline: true },
                    { name: '📦 Entrega/Serviço', value: detalheServico, inline: true }
                )
                .setFooter({ text: `ID do Produto: ${produtoId}` })
                .setTimestamp();
            
            if (bannerUrl && bannerUrl.startsWith('http')) {
                produtoEmbed.setImage(bannerUrl);
            }

            // Cria o Botão de Compra
            const row = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setCustomId(`comprar_${produtoId}`)
                        .setLabel('🛒 Comprar (PIX Manual)')
                        .setStyle(ButtonStyle.Success)
                        .setDisabled(false), 
                );

            const canalVendas = interaction.client.channels.cache.get(canalVendasId);
            if (canalVendas) {
                await canalVendas.send({ embeds: [produtoEmbed], components: [row] });
                
                await interaction.editReply({
                    content: `✅ Produto "${nome}" adicionado com sucesso e postado no canal de vendas.`,
                    ephemeral: true
                });
            } else {
                await interaction.editReply('❌ Erro: O canal de vendas não foi encontrado. Verifique a configuração.');
            }
        }
        
        // 2c. Processamento do Modal de Preferência de Checkout (NOVO PASSO!)
        if (interaction.customId.startsWith('modalCheckoutPref_')) {
            await interaction.deferReply({ ephemeral: true });

            const produtoId = interaction.customId.split('_')[1];
            const userPreference = interaction.fields.getTextInputValue('inputPref') || 'Nenhuma preferência especificada.';
            
            try {
                const produtos = loadJSON('produtos.json');
                const config = loadJSON('config.json');
                
                const produto = produtos[produtoId];
                const chavePix = config.chave_pix;
    
                if (!produto) {
                     return interaction.editReply({ content: '❌ Produto não encontrado.', ephemeral: true });
                }
                if (!config.categoria_checkout_id || !chavePix) {
                    return interaction.editReply({ content: '❌ Configuração incompleta. Use `/configbot` e defina a Categoria de Checkout e a Chave PIX.', ephemeral: true });
                }
    
                // 1. Criar o Canal/Ticket de Checkout Privado
                const canalCheckout = await interaction.guild.channels.create({
                    name: `checkout-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 15)}`,
                    type: ChannelType.GuildText,
                    parent: config.categoria_checkout_id,
                    permissionOverwrites: [
                        { id: interaction.guild.id, deny: ['ViewChannel'] },
                        { id: interaction.user.id, allow: ['ViewChannel', 'SendMessages', 'AttachFiles'] },
                        { id: client.user.id, allow: ['ViewChannel', 'SendMessages', 'ManageChannels'] },
                        { id: process.env.ADMIN_ID, allow: ['ViewChannel', 'SendMessages'] }, 
                    ],
                });
    
                const externalReference = `${produtoId}_${interaction.user.id}_${Date.now()}`;
    
                // 2. Geração da Mensagem de Pagamento Manual
                const checkoutEmbed = new EmbedBuilder()
                    .setTitle(`💸 Finalize seu Pagamento (PIX Manual)`)
                    .setColor('#FFD700')
                    .setDescription(`
                        Para comprar **${produto.nome}** (R$ ${produto.preco}):
                        
                        1. Copie e use a Chave PIX abaixo.
                        2. Faça o pagamento de **R$ ${produto.preco}**.
                        3. Envie o **comprovante de pagamento** neste canal.
                        
                        **⚠️ Aviso:** A entrega será feita manualmente por um administrador.
                    `) 
                    .addFields(
                        { name: '🔑 Chave PIX (Copia e Cola)', value: `\`${chavePix}\``, inline: false },
                        { name: '⭐ Preferência de Jogo', value: userPreference, inline: false }, // ADICIONADO A PREFERÊNCIA AQUI
                        { name: 'Status', value: 'Aguardando Pagamento/Comprovante...', inline: true },
                        { name: 'Comprador', value: `<@${interaction.user.id}>`, inline: true }
                    );
    
                // Botão para o ADMIN aprovar a entrega
                const rowAdmin = new ActionRowBuilder()
                    .addComponents(
                        new ButtonBuilder()
                            .setCustomId(`aprovar_${produtoId}_${interaction.user.id}_${canalCheckout.id}`) 
                            .setLabel('✅ APROVAR ENTREGA (Admin Only)')
                            .setStyle(ButtonStyle.Success)
                            .setDisabled(false), 
                    );
    
    
                await canalCheckout.send({ content: `Olá ${interaction.user}, seu ticket de compra para **${produto.nome}** foi criado.`, embeds: [checkoutEmbed], components: [rowAdmin] });
                
                await interaction.editReply({ content: `✅ Checkout iniciado! Vá para o canal ${canalCheckout} para pagar e enviar o comprovante.`, ephemeral: true });
    
                // 3. Salvar o estado para rastreamento
                const pendentes = loadJSON('pendentes.json');
                pendentes[canalCheckout.id] = { channelId: canalCheckout.id, userId: interaction.user.id, productId: produtoId, externalRef: externalReference, preference: userPreference };
                saveJSON('pendentes.json', pendentes);
    
            } catch (error) {
                console.error('Erro IRRECUPERÁVEL no checkout:', error);
                await interaction.editReply({ content: '❌ Ocorreu um erro interno durante o checkout. Verifique o console do bot.', ephemeral: true });
            }
        }
    }
    
    // --- Lógica de Botão de Compra (PASSO AGORA APENAS MOSTRA O MODAL) ---
    if (interaction.isButton() && interaction.customId.startsWith('comprar_')) {
        
        const produtoId = interaction.customId.split('_')[1];
        
        try {
            const produtos = loadJSON('produtos.json');
            const produto = produtos[produtoId];

            if (!produto) {
                 return interaction.reply({ content: '❌ Produto não encontrado.', ephemeral: true });
            }

            // 1. Cria o Modal de Preferência/Nota
            const modal = new ModalBuilder()
                .setCustomId(`modalCheckoutPref_${produtoId}`) 
                .setTitle(`Nota para ${produto.nome}`);

            // 2. Campo de Texto (Paragraph para permitir texto longo)
            const prefInput = new TextInputBuilder()
                .setCustomId('inputPref')
                .setLabel("Gostaria de algo específico? (Opcional)")
                .setStyle(TextInputStyle.Paragraph)
                .setPlaceholder('Ex: Se possível, um jogo de RPG ou tiro. (Lembre-se: o conteúdo é aleatório!)')
                .setRequired(false);

            const firstRow = new ActionRowBuilder().addComponents(prefInput);
            modal.addComponents(firstRow);
            
            // 3. Mostra o Modal ao usuário
            await interaction.showModal(modal);

        } catch (error) {
            console.error('Erro ao mostrar modal de preferência:', error);
            await interaction.reply({ content: '❌ Ocorreu um erro ao iniciar a compra.', ephemeral: true });
        }
    }
    
    // --- LÓGICA DO BOTÃO DE APROVAÇÃO DO ADMIN ---
    if (interaction.isButton() && interaction.customId.startsWith('aprovar_')) {
        await interaction.deferReply({ ephemeral: true });

        // 1. Verifica se quem clicou é o Admin
        if (interaction.user.id !== process.env.ADMIN_ID) {
            return interaction.editReply('❌ Apenas o administrador pode aprovar esta entrega.');
        }

        const parts = interaction.customId.split('_');
        const productId = parts[1];
        const userId = parts[2];
        const channelId = parts[3];
        
        try {
            const config = loadJSON('config.json');
            const produtos = loadJSON('produtos.json');
            const produtoNome = produtos[productId] ? produtos[productId].nome : 'Produto Desconhecido';
            const user = await client.users.fetch(userId);
            const checkoutChannel = interaction.client.channels.cache.get(channelId);

            // A. LOG E ENTREGA
            const logChannel = client.channels.cache.get(config.canal_log_id);
            const feedbackChannel = client.channels.cache.get(config.canal_feedback_id);

            if (logChannel) {
                logChannel.send(`✅ **VENDA APROVADA MANUALMENTE:**\nProduto: **${produtoNome}**\nComprador: <@${userId}>\nAprovador: <@${interaction.user.id}>`);
            }

            // B. Entregar o Produto (MOCK DE ENTREGA - SUBSTITUA ISSO!)
            const entregaEmbed = new EmbedBuilder()
                .setTitle('🎉 PRODUTO ENTREGUE! (Aprovação Admin)')
                .setDescription(`Seu pagamento foi verificado e aprovado pelo administrador! Sua entrega foi enviada por DM e está abaixo.`)
                .addFields({ name: 'Link/Chave', value: '`[CONTEÚDO REAL DO PRODUTO AQUI]`' }) 
                .setColor('#00ff00'); 

            await user.send({ embeds: [entregaEmbed] }).catch(e => console.error(`Não foi possível enviar DM para ${user.tag}:`, e));

            // C. Finalizar e Excluir o Canal de Checkout
            if (checkoutChannel) {
                await interaction.message.edit({ components: [] }).catch(e => console.error("Erro ao remover botões:", e));
                
                await checkoutChannel.send({ embeds: [entregaEmbed], content: `${user}, obrigado pela compra! \n\n**Avalie nosso serviço no canal ${feedbackChannel ? feedbackChannel.toString() : 'de feedback'}!** \n\nEste canal será deletado em 30 segundos.` });
                
                setTimeout(() => checkoutChannel.delete().catch(e => console.error("Erro ao deletar canal:", e)), 30000);
            }

            // D. Remover do rastreamento de pendentes
            const pendentes = loadJSON('pendentes.json');
            delete pendentes[channelId];
            saveJSON('pendentes.json', pendentes);

            return interaction.editReply({ content: '✅ Entrega aprovada e enviada! O canal será fechado em breve.', ephemeral: true });

        } catch (error) {
            console.error('Erro na aprovação manual:', error);
            return interaction.editReply({ content: '❌ Ocorreu um erro ao processar a aprovação.', ephemeral: true });
        }
    }
});


// 4. INÍCIO DO BOT E SERVIDOR
client.once('ready', () => {
    console.log(`Bot logado como ${client.user.tag}!`);
    console.log('-------------------------------------------');
    console.log('STATUS DAS CHAVES:');
    console.log(`Token Discord: ${process.env.DISCORD_TOKEN ? 'OK' : 'FALHOU'}`);
    console.log(`ADMIN ID LIDO: ${process.env.ADMIN_ID ? 'OK' : 'FALHOU (Obrigatório!)'}`);
    console.log('-------------------------------------------');
    
    // Inicia o servidor Webhook Express (agora sem rotas de webhook)
    app.listen(WEBHOOK_PORT, () => {
        console.log(`Servidor Express rodando na porta ${WEBHOOK_PORT} (Sem Webhooks)`);
    });
});

client.login(process.env.DISCORD_TOKEN);