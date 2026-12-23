// support-service.js
import { supabase } from './supabase.js';

class SupportService {
    constructor() {
        this.activeUser = JSON.parse(localStorage.getItem('activeUser'));
        this.uid = this.activeUser?.id;
        this.chatSessions = new Map();
        this.aiContexts = new Map();
        this.realtimeSubscriptions = new Map();
        
        this.init();
    }

    async init() {
        // Verify a real Supabase Auth session before assigning a private support identity.
        try {
            const { data: { user }, error } = await supabase.auth.getUser();
            if (error || !user) {
                this.activeUser = null;
                this.uid = null;
                return false;
            }
            const { data: profile, error: profileError } = await supabase
                .from('users')
                .select('id, auth_user_id, full_name, email, phone, logo_url, is_banned, is_deleted')
                .eq('auth_user_id', user.id)
                .maybeSingle();
            if (profileError || !profile || profile.is_banned || profile.is_deleted) {
                this.activeUser = null;
                this.uid = null;
                return false;
            }
            this.activeUser = profile;
            this.uid = profile.id;
            return true;
        } catch (error) {
            console.error('Support authentication check failed:', error);
            this.activeUser = null;
            this.uid = null;
            return false;
        }
    }

    // ====================
    // KNOWLEDGE BASE METHODS
    // ====================

    async getKBCategories() {
        const { data: categories, error } = await supabase
            .from('help_categories')
            .select('*')
            .eq('is_active', true)
            .order('sort_order', { ascending: true });
        if (error) throw error;
        const { data: articles, error: articleError } = await supabase
            .from('help_articles')
            .select('category')
            .eq('is_published', true);
        if (articleError) throw articleError;
        return (categories || []).map(category => ({
            ...category,
            article_count: (articles || []).filter(article =>
                String(article.category || '').toLowerCase() === String(category.name || '').toLowerCase()
            ).length
        }));
    }

    async getKBArticles(categoryId = null, search = '', limit = 20) {
        try {
            let categoryName = null;
            if (categoryId) {
                const { data: category, error: categoryError } = await supabase
                    .from('help_categories')
                    .select('name')
                    .eq('id', categoryId)
                    .maybeSingle();
                if (categoryError) throw categoryError;
                if (!category) return [];
                categoryName = category.name;
            }
            let query = supabase
                .from('help_articles')
                .select('*')
                .eq('is_published', true)
                .order('created_at', { ascending: false })
                .limit(100);
            if (categoryName) query = query.ilike('category', categoryName);
            const { data, error } = await query;
            if (error) throw error;
            const term = String(search || '').trim().toLowerCase();
            return (data || []).filter(article => !term ||
                String(article.title || '').toLowerCase().includes(term) ||
                String(article.content || '').toLowerCase().includes(term)
            ).slice(0, limit);
        } catch (error) {
            console.error('Error fetching Help Center articles:', error);
            throw error;
        }
    }

    async getKBArticle(articleId) {
        const { data, error } = await supabase
            .from('help_articles')
            .select('*')
            .eq('id', articleId)
            .eq('is_published', true)
            .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('This Help Center article is no longer available.');
        return data;
    }

    async incrementArticleViews(articleId) {
        const { error } = await supabase.from('help_article_views').insert({
            article_id: articleId,
            user_id: this.uid || null
        });
        if (error) {
            console.warn('Could not record Help Center article view:', error);
        }
    }

    async rateKBArticle(articleId, helpful) {
        if (!this.uid) throw new Error('Please sign in to rate this article.');
        const { error } = await supabase.from('help_article_feedback').upsert({
            article_id: articleId,
            user_id: this.uid,
            helpful: !!helpful,
            created_at: new Date().toISOString()
        }, { onConflict: 'article_id,user_id' });
        if (error) throw error;
        return true;
    }

    async searchKnowledgeBase(query) {
        return this.getKBArticles(null, query, 20);
    }

    // ====================
    // FAQ METHODS
    // ====================

    async getFAQ() {
        try {
            const { data, error } = await supabase
                .from('help_faqs')
                .select('id,question,answer,category,sort_order')
                .eq('is_active', true)
                .order('sort_order', { ascending: true });
            if (error) throw error;
            return data?.length ? data : this.getDefaultFAQ();
        } catch (error) {
            console.error('Error fetching Help Center FAQ:', error);
            return this.getDefaultFAQ();
        }
    }

    getDefaultFAQ() {
        return [
            { question: 'How do I create an invoice?', answer: 'Open New Invoice, choose Create Manually, enter the customer details, add your items, review the totals and save.' },
            { question: 'Can I import an item list?', answer: 'Yes. Choose Import CSV or Import PDF, or paste a multi-line item list into the bulk-paste field in the manual invoice form. Review every row before saving.' },
            { question: 'Why is my invoice not saving?', answer: 'Check that you are signed in, online, have entered a customer name and at least one item, and that all quantities and prices are valid. Read the error shown by the form.' },
            { question: 'How do I add my business logo?', answer: 'Open your profile or branding settings, upload your logo and save. Preview an invoice to confirm the result.' },
            { question: 'Where can I find reports?', answer: 'Open Reports from your dashboard navigation and choose the reporting period you want to review.' },
            { question: 'How do I reach a human support person?', answer: 'Open Support, start a chat and request a human teammate, or create a support ticket you can follow.' }
        ];
    }

    // ====================
    // TICKET SYSTEM METHODS
    // ====================

    async getTickets(status = null) {
        try {
            let query = supabase
    .from('support_tickets')
    .select(`
        *,
        assigned_admin:users!assigned_admin_id(full_name),
        message_count:ticket_messages(count)
    `)
                .eq('user_id', this.uid)
                .order('created_at', { ascending: false });

            if (status) {
                query = query.eq('status', status);
            }

            const { data, error } = await query;

            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Error fetching tickets:', error);
            throw error;
        }
    }

    async getTicket(ticketId) {
        try {
            const { data, error } = await supabase
                .from('support_tickets')
                .select(`
                    *,
                    assigned_admin:users!assigned_admin_id(full_name)
                `)
                .eq('id', ticketId)
                .eq('user_id', this.uid)
                .single();

            if (error) throw error;
            return data;
        } catch (error) {
            console.error('Error fetching ticket:', error);
            throw error;
        }
    }

    async getTicketMessages(ticketId) {
        try {
            const { data, error } = await supabase
                .from('ticket_messages')
                .select(`
                    *,
                    user:users(full_name)
                `)
                .eq('ticket_id', ticketId)
                .order('created_at', { ascending: true });
            if (error) throw error;

            const messages = data || [];
            for (const message of messages) {
                const files = Array.isArray(message.attachments) ? message.attachments : [];
                message.attachments = await Promise.all(files.map(async file => {
                    if (!file?.path) return file;
                    const { data: signed, error: signedError } = await supabase.storage
                        .from('support-attachments')
                        .createSignedUrl(file.path, 60 * 60 * 24 * 7);
                    if (signedError) {
                        console.warn('Could not refresh support attachment URL:', signedError);
                        return file;
                    }
                    return { ...file, url: signed.signedUrl };
                }));
            }
            return messages;
        } catch (error) {
            console.error('Error fetching ticket messages:', error);
            throw error;
        }
    }

    async createTicket(ticketData) {
        try {
            // Generate ticket number
            const date = new Date();
            const ticketNumber = `T${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

            // Upload attachments if any
            let attachments = [];
            if (ticketData.attachments && ticketData.attachments.length > 0) {
                attachments = await this.uploadAttachments(ticketData.attachments, 'ticket_attachments');
            }

            // Create ticket
            const ticket = {
                ticket_number: ticketNumber,
                user_id: this.uid,
                user_name: this.activeUser?.full_name || this.activeUser?.username || 'Vsbil User',
                user_email: this.activeUser?.email || null,
                subject: ticketData.subject,
                message: ticketData.description,
                description: ticketData.description,
                category: ticketData.category || 'general',
                priority: ticketData.priority || 'medium',
                status: 'open'
            };

            const { data: createdTicket, error: ticketError } = await supabase
                .from('support_tickets')
                .insert([ticket])
                .select()
                .single();

            if (ticketError) throw ticketError;

            // Create initial message
            const message = {
                ticket_id: createdTicket.id,
                user_id: this.uid,
                message: ticketData.description,
                sender_type: 'user',
                attachments: attachments
            };

            const { error: messageError } = await supabase
                .from('ticket_messages')
                .insert([message]);

            if (messageError) throw messageError;

            // Notify admins
            await this.notifyAdmins('new_ticket', {
                ticket_id: createdTicket.id,
                ticket_number: ticketNumber,
                subject: ticketData.subject,
                user_name: this.activeUser?.full_name || 'User'
            });

            return createdTicket;
        } catch (error) {
            console.error('Error creating ticket:', error);
            throw error;
        }
    }

    async addTicketReply(ticketId, message, attachments = []) {
        try {
            // Upload attachments if any
            let uploadedAttachments = [];
            if (attachments.length > 0) {
                uploadedAttachments = await this.uploadAttachments(attachments, 'ticket_attachments');
            }

            // Create message
            const messageData = {
                ticket_id: ticketId,
                user_id: this.uid,
                message: message,
                sender_type: 'user',
                attachments: uploadedAttachments
            };

            const { data, error } = await supabase
                .from('ticket_messages')
                .insert([messageData])
                .select()
                .single();

            if (error) throw error;

            // Update ticket timestamp
            await supabase
                .from('support_tickets')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', ticketId);

            return data;
        } catch (error) {
            console.error('Error adding ticket reply:', error);
            throw error;
        }
    }

    // ====================
    // LIVE CHAT METHODS
    // ====================

    async startChat() {
        try {
            const sessionId = `chat_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            const sessionData = {
                session_id: sessionId,
                user_id: this.uid,
                user_email: this.activeUser?.email,
                user_name: this.activeUser?.full_name || this.activeUser?.username,
                status: 'active',
                ai_handled: true,
                started_at: new Date().toISOString()
            };

            const { data, error } = await supabase
                .from('live_chat_sessions')
                .insert([sessionData])
                .select()
                .single();

            if (error) throw error;

            // Store in memory
            this.chatSessions.set(sessionId, {
                session: data,
                messages: [],
                aiContext: {}
            });

            return sessionId;
        } catch (error) {
            console.error('Error starting chat:', error);
            throw error;
        }
    }

    async getActiveChatSession() {
        try {
            const { data, error } = await supabase
                .from('live_chat_sessions')
                .select('*')
                .eq('user_id', this.uid)
                .eq('status', 'active')
                .order('started_at', { ascending: false })
                .limit(1)
                .single();

            if (error) {
                if (error.code === 'PGRST116') return null; // No rows returned
                throw error;
            }

            return data;
        } catch (error) {
            console.error('Error getting active chat session:', error);
            throw error;
        }
    }

    async getChatMessages(sessionId) {
        try {
            const { data, error } = await supabase
                .from('chat_messages')
                .select('*')
                .eq('session_id', sessionId)
                .order('created_at', { ascending: true });

            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Error fetching chat messages:', error);
            throw error;
        }
    }

    async sendChatMessage(sessionId, message) {
        try {
            // Save user message
            const userMessage = {
                session_id: sessionId,
                sender_type: 'user',
                sender_id: this.uid,
                message: message,
                created_at: new Date().toISOString()
            };

            const { error: userError } = await supabase
                .from('chat_messages')
                .insert([userMessage]);

            if (userError) throw userError;

            // Generate AI response
            const aiResponse = await this.generateAIResponse(sessionId, message);

            // Save AI response
            const aiMessage = {
                session_id: sessionId,
                sender_type: 'ai',
                message: aiResponse,
                created_at: new Date().toISOString()
            };

            const { error: aiError } = await supabase
                .from('chat_messages')
                .insert([aiMessage]);

            if (aiError) throw aiError;

            // Check if transfer to admin is needed
            await this.checkForAdminTransfer(sessionId, message);

            return aiResponse;
        } catch (error) {
            console.error('Error sending chat message:', error);
            throw error;
        }
    }

    async generateAIResponse(sessionId, userMessage) {
        // Get or create AI context for this session
        if (!this.aiContexts.has(sessionId)) {
            this.aiContexts.set(sessionId, {
                messageCount: 0,
                lastTopics: [],
                needsAdmin: false
            });
        }

        const context = this.aiContexts.get(sessionId);
        context.messageCount++;

        // Simple AI response logic (in production, integrate with OpenAI GPT)
        const responses = {
            greeting: [
                "Hello! I'm your Vsbil AI assistant. How can I help you today?",
                "Hi there! I'm here to help with any questions about Vsbil.",
                "Welcome! I'm your AI assistant. What can I help you with?"
            ],
            invoice: [
                "I can help with invoice-related questions. You can create invoices from the dashboard.",
                "For invoice issues, check the invoices section in your dashboard.",
                "Invoice management is easy with Vsbil. What specific issue are you having?"
            ],
            payment: [
                "Payment questions can be addressed in the billing section.",
                "I can help with payment issues. Check your billing settings.",
                "For payment problems, verify your payment method in settings."
            ],
            technical: [
                "Technical issues can often be solved by clearing cache or using a different browser.",
                "Could you describe the technical problem in more detail?",
                "Try refreshing the page or logging out and back in for technical issues."
            ],
            general: [
                "I understand. Let me help you with that.",
                "Thanks for sharing. Here's what I suggest...",
                "I see. Here's some information that might help..."
            ]
        };

        const lowerMessage = userMessage.toLowerCase();

        // Determine response type
        let responseType = 'general';
        if (context.messageCount === 1) responseType = 'greeting';
        else if (lowerMessage.includes('invoice') || lowerMessage.includes('bill')) responseType = 'invoice';
        else if (lowerMessage.includes('payment') || lowerMessage.includes('pay')) responseType = 'payment';
        else if (lowerMessage.includes('error') || lowerMessage.includes('bug') || lowerMessage.includes('technical')) responseType = 'technical';

        // Get random response from appropriate category
        const responseArray = responses[responseType] || responses.general;
        const response = responseArray[Math.floor(Math.random() * responseArray.length)];

        // Update context
        context.lastTopics.push(responseType);
        if (context.lastTopics.length > 5) context.lastTopics.shift();

        return response;
    }

    async checkForAdminTransfer(sessionId, userMessage) {
        const context = this.aiContexts.get(sessionId);
        if (!context) return;

        // Check if admin transfer is needed
        const needsAdminKeywords = [
            'human', 'person', 'agent', 'real person',
            'urgent', 'emergency', 'critical',
            'manager', 'supervisor', 'escalate',
            'not working', 'broken', 'failed'
        ];

        const lowerMessage = userMessage.toLowerCase();
        const needsAdmin = needsAdminKeywords.some(keyword => lowerMessage.includes(keyword)) || context.messageCount >= 5;

        if (needsAdmin && !context.needsAdmin) {
            context.needsAdmin = true;
            await this.transferToAdmin(sessionId);
        }
    }

    async transferToAdmin(sessionId) {
        try {
            // Find available admin
            const admin = await this.findAvailableAdmin();
            
            if (!admin) {
                // No admin available
                const noAdminMessage = {
                    session_id: sessionId,
                    sender_type: 'ai',
                    message: "All our support agents are currently busy. I'll continue assisting you and notify an agent as soon as one becomes available.",
                    created_at: new Date().toISOString()
                };

                await supabase
                    .from('chat_messages')
                    .insert([noAdminMessage]);

                return false;
            }

            // Update session with admin
            const { error } = await supabase
                .from('live_chat_sessions')
                .update({
                    ai_handled: false,
                    assigned_admin_id: admin.id,
                    transferred_at: new Date().toISOString()
                })
                .eq('session_id', sessionId);

            if (error) throw error;

            // Send transfer message
            const transferMessage = {
                session_id: sessionId,
                sender_type: 'ai',
                message: "I'm transferring you to one of our support agents. Please hold for a moment...",
                created_at: new Date().toISOString()
            };

            await supabase
                .from('chat_messages')
                .insert([transferMessage]);

            // Send admin welcome message
            const adminMessage = {
                session_id: sessionId,
                sender_type: 'admin',
                sender_id: admin.id,
                message: `Hello! This is ${admin.full_name}. How can I help you today?`,
                created_at: new Date().toISOString()
            };

            await supabase
                .from('chat_messages')
                .insert([adminMessage]);

            // Update admin availability
            await supabase
                .from('admin_availability')
                .update({ current_chats: admin.current_chats + 1 })
                .eq('user_id', admin.id);

            return true;
        } catch (error) {
            console.error('Error transferring to admin:', error);
            throw error;
        }
    }

    async findAvailableAdmin() {
        try {
            const { data, error } = await supabase
                .from('admin_availability')
                .select(`
                    *,
                    user:users(full_name, email)
                `)
                .eq('is_available', true)
                .lt('current_chats', supabase.raw('max_concurrent_chats'))
                .order('current_chats', { ascending: true })
                .limit(1)
                .single();

            if (error) return null;
            return data;
        } catch (error) {
            console.error('Error finding available admin:', error);
            return null;
        }
    }

    async markChatAsPremium(sessionId) {
        try {
            const { error } = await supabase
                .from('live_chat_sessions')
                .update({ is_premium: true })
                .eq('session_id', sessionId);

            if (error) throw error;
        } catch (error) {
            console.error('Error marking chat as premium:', error);
            throw error;
        }
    }

    subscribeToChat(sessionId, callback) {
        const channel = supabase
            .channel(`chat_${sessionId}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
                filter: `session_id=eq.${sessionId}`
            }, (payload) => {
                callback(payload.new);
            })
            .subscribe();

        this.realtimeSubscriptions.set(sessionId, channel);
        return channel;
    }

    unsubscribeFromChat(sessionId) {
        const channel = this.realtimeSubscriptions.get(sessionId);
        if (channel) {
            supabase.removeChannel(channel);
            this.realtimeSubscriptions.delete(sessionId);
        }
    }

    // ====================
    // PREMIUM SUPPORT METHODS
    // ====================

    async getPremiumSupportStatus() {
        try {
            // Check user's subscription for premium support
            const { data, error } = await supabase
                .from('user_subscriptions')
                .select('*')
                .eq('user_id', this.uid)
                .eq('status', 'active')
                .eq('plan_features->>premium_support', 'true')
                .single();

            if (error) {
                if (error.code === 'PGRST116') {
                    return { has_premium_support: false };
                }
                throw error;
            }

            return {
                has_premium_support: true,
                plan_name: data.plan_name,
                expires_at: data.expires_at,
                features: data.plan_features || []
            };
        } catch (error) {
            console.error('Error fetching premium support status:', error);
            return { has_premium_support: false };
        }
    }

    async getPremiumSupportBenefits() {
        try {
            const status = await this.getPremiumSupportStatus();
            
            if (status.has_premium_support) {
                return {
                    priority_support: true,
                    dedicated_support_agent: true,
                    phone_support: true,
                    response_time_guarantee: '1 hour',
                    extended_support_hours: '24/7',
                    screen_sharing: true,
                    account_manager: true,
                    is_premium: true
                };
            } else {
                return {
                    priority_support: false,
                    dedicated_support_agent: false,
                    phone_support: false,
                    response_time_guarantee: '24 hours',
                    extended_support_hours: 'Business hours',
                    screen_sharing: false,
                    account_manager: false,
                    is_premium: false
                };
            }
        } catch (error) {
            console.error('Error fetching premium benefits:', error);
            throw error;
        }
    }

    // ====================
    // SYSTEM STATUS METHODS
    // ====================

    async getSystemStatus() {
        try {
            // Check various system components
            const checks = await Promise.allSettled([
                this.checkDatabase(),
                this.checkAPI(),
                this.checkEmailService(),
                this.checkStorage()
            ]);

            return {
                database: checks[0].status === 'fulfilled' && checks[0].value,
                api: checks[1].status === 'fulfilled' && checks[1].value,
                email: checks[2].status === 'fulfilled' && checks[2].value,
                storage: checks[3].status === 'fulfilled' && checks[3].value,
                timestamp: new Date().toISOString()
            };
        } catch (error) {
            console.error('Error checking system status:', error);
            throw error;
        }
    }

    async checkDatabase() {
        try {
            const { data, error } = await supabase
                .from('users')
                .select('id')
                .limit(1);

            return !error;
        } catch (error) {
            return false;
        }
    }

    async checkAPI() {
        try {
            const response = await fetch('https://vsbil-backend.onrender.com/healthz', {
                method: 'GET',
                cache: 'no-store'
            });
            if (!response.ok) return false;
            const data = await response.json();
            return data?.status === 'ok';
        } catch (error) {
            return false;
        }
    }

    async checkEmailService() {
        try {
            const { data, error } = await supabase.functions.invoke('contact-notification', {
                body: { action: 'health' }
            });
            return !error && data?.status === 'operational';
        } catch (error) {
            return false;
        }
    }

    async checkStorage() {
        try {
            // Check access to the app's existing public media bucket rather than
            // listing every bucket, which requires elevated storage permissions.
            const { error } = await supabase.storage.from('media').list('', { limit: 1 });
            return !error;
        } catch (error) {
            return false;
        }
    }

    async getStatusHistory() {
        try {
            const { data, error } = await supabase
                .from('system_status_history')
                .select('*')
                .order('timestamp', { ascending: false })
                .limit(50);

            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Error fetching status history:', error);
            return [];
        }
    }

    // ====================
    // CONTACT FORM METHODS
    // ====================

    async submitContactForm(formData) {
        try {
            // Upload attachments if any
            let attachments = [];
            if (formData.attachments && formData.attachments.length > 0) {
                attachments = await this.uploadAttachments(formData.attachments, 'contact_attachments');
            }

            // Create contact submission
            const submission = {
                user_id: this.uid,
                name: formData.name,
                email: formData.email,
                subject: formData.subject,
                message: formData.message,
                attachments: attachments,
                status: 'pending'
            };

            const { data, error } = await supabase
                .from('contact_submissions')
                .insert([submission])
                .select()
                .single();

            if (error) throw error;

            // Send email notification to support
            await this.sendContactNotification(data.id);

            return data;
        } catch (error) {
            console.error('Error submitting contact form:', error);
            throw error;
        }
    }

    // ====================
    // UTILITY METHODS
    // ====================

    async uploadAttachments(files, folder) {
        try {
            const { data: { user }, error: authError } = await supabase.auth.getUser();
            if (authError || !user) throw new Error('Please sign in before uploading support attachments.');
            const uploadedFiles = [];

            for (const file of files) {
                const fileExt = (file.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 10);
                const filePath = `${user.id}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 11)}.${fileExt}`;
                const { error } = await supabase.storage
                    .from('support-attachments')
                    .upload(filePath, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
                if (error) throw error;

                const { data: signed, error: signedError } = await supabase.storage
                    .from('support-attachments')
                    .createSignedUrl(filePath, 60 * 60 * 24 * 7);
                if (signedError) throw signedError;

                uploadedFiles.push({
                    name: file.name,
                    type: file.type,
                    size: file.size,
                    bucket: 'support-attachments',
                    path: filePath,
                    url: signed.signedUrl
                });
            }
            return uploadedFiles;
        } catch (error) {
            console.error('Error uploading support attachments:', error);
            throw error;
        }
    }

    async notifyAdmins(type, data) {
        try {
            const { data: admins } = await supabase
                .from('users')
                .select('id')
                .eq('is_admin', true);

            if (!admins || admins.length === 0) return;

            // Create notifications for admins
            const notifications = admins.map(admin => ({
                user_id: admin.id,
                type: type,
                title: this.getNotificationTitle(type),
                message: this.getNotificationMessage(type, data),
                data: data,
                is_read: false
            }));

            await supabase
                .from('notifications')
                .insert(notifications);
        } catch (error) {
            console.error('Error notifying admins:', error);
        }
    }

    getNotificationTitle(type) {
        const titles = {
            'new_ticket': 'New Support Ticket',
            'chat_transfer': 'Live Chat Transfer',
            'urgent_ticket': 'Urgent Support Ticket',
            'premium_chat': 'Premium Support Chat'
        };
        return titles[type] || 'New Notification';
    }

    getNotificationMessage(type, data) {
        switch (type) {
            case 'new_ticket':
                return `New ticket #${data.ticket_number} from ${data.user_name}`;
            case 'chat_transfer':
                return `Chat transferred from AI to human agent`;
            case 'urgent_ticket':
                return `Urgent ticket requires attention`;
            case 'premium_chat':
                return `Premium user started chat`;
            default:
                return 'You have a new notification';
        }
    }

    async sendContactNotification(submissionId) {
        try {
            const { data, error } = await supabase.functions.invoke('contact-notification', {
                body: { submission_id: submissionId }
            });
            if (error) throw error;
            if (data?.sent !== true) {
                console.warn('Contact message was saved, but the email notification is not configured:', data);
                return false;
            }
            return true;
        } catch (error) {
            // The contact record is already stored. A notification failure must
            // not discard the user's message or make them submit it again.
            console.warn('Contact message saved; notification email could not be sent:', error);
            return false;
        }
    }

    // Resource URLs
    async getUserGuideUrl() {
        return 'https://vsbil.com/downloads/user-guide.pdf';
    }

    async getImportTemplateUrl() {
        return 'https://vsbil.com/downloads/import-templates.zip';
    }

    async getReportTemplateUrl() {
        return 'https://vsbil.com/downloads/report-templates.zip';
    }

    async getBrandingKitUrl() {
        return 'https://vsbil.com/downloads/branding-kit.zip';
    }

    async transferChatToAdmin(sessionId) {
        try {
            return await this.transferToAdmin(sessionId);
        } catch (error) {
            console.error('Error transferring chat:', error);
            return false;
        }
    }
}

export const supportService = new SupportService();