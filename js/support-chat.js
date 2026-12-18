// support-chat.js
import { supabase } from './supabase.js';

class VsbilSupportChat {
    constructor() {
        this.user = JSON.parse(localStorage.getItem('activeUser'));
        this.uid = this.user?.id;
        this.currentTicket = null;
        this.isAdmin = this.user?.is_admin || false;
        this.chatSocket = null;
        this.aiEnabled = true;
        this.aiInitialGreetingSent = false;
        this.unreadMessages = 0;
        this.adminOnline = false;
        this.typingIndicator = false;
        
        this.init();
    }
    
    async init() {
        await this.checkUser();
        this.setupUI();
        this.setupEventListeners();
        this.checkExistingTickets();
        this.checkAdminStatus();
        
        // Setup real-time listeners
        this.setupRealtime();
    }
    
    async checkUser() {
        if (!this.uid) {
            this.showLoginPrompt();
            return false;
        }
        
        // Verify user exists
        const { data: user } = await supabase
            .from('users')
            .select('id, full_name, email, is_admin')
            .eq('id', this.uid)
            .single();
            
        if (!user) {
            this.showLoginPrompt();
            return false;
        }
        
        this.user = user;
        this.isAdmin = user.is_admin || false;
        return true;
    }
    
    showLoginPrompt() {
        const chatContainer = document.getElementById('supportChatContainer');
        if (chatContainer) {
            chatContainer.innerHTML = `
                <div class="login-prompt">
                    <div class="login-prompt-content">
                        <i class="fas fa-sign-in-alt"></i>
                        <h3>Login Required</h3>
                        <p>Please log in to use the support chat</p>
                        <button class="btn-primary" onclick="window.location.href='./login.html'">
                            <i class="fas fa-sign-in-alt"></i> Go to Login
                        </button>
                    </div>
                </div>
            `;
        }
    }
    
    setupUI() {
        // Create chat container if it doesn't exist
        if (!document.getElementById('supportChatContainer')) {
            this.createChatContainer();
        }
        
        this.updateUI();
    }
    
    createChatContainer() {
        const chatHTML = `
            <div id="supportChatContainer" class="support-chat-container">
                <div class="chat-header">
                    <div class="chat-header-info">
                        <i class="fas fa-headset"></i>
                        <div>
                            <h3>Vsbil Support</h3>
                            <div class="chat-status" id="chatStatus">
                                <span class="status-indicator online"></span>
                                <span class="status-text">Connecting...</span>
                            </div>
                        </div>
                    </div>
                    <div class="chat-header-actions">
                        <button class="btn-icon" id="minimizeChat" title="Minimize">
                            <i class="fas fa-minus"></i>
                        </button>
                        <button class="btn-icon" id="closeChat" title="Close">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                </div>
                
                <div class="chat-body" id="chatBody">
                    <div class="chat-messages" id="chatMessages">
                        <div class="welcome-message">
                            <div class="message-bubble ai">
                                <div class="message-header">
                                    <strong>Vsbil AI Assistant</strong>
                                    <span class="message-time">${new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                                </div>
                                <div class="message-content">
                                    Hello! I'm your Vsbil AI assistant. I can help you with:
                                    <ul>
                                        <li>Invoice creation and management</li>
                                        <li>Billing and payment questions</li>
                                        <li>Technical troubleshooting</li>
                                        <li>Account settings and features</li>
                                    </ul>
                                    How can I help you today?
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="typing-indicator" id="typingIndicator">
                        <div class="typing-dots">
                            <span></span><span></span><span></span>
                        </div>
                        <span>Vsbil AI is typing...</span>
                    </div>
                </div>
                
                <div class="chat-footer">
                    <div class="chat-input-container">
                        <div class="input-actions">
                            <button class="btn-icon" id="attachFile" title="Attach file">
                                <i class="fas fa-paperclip"></i>
                            </button>
                            <button class="btn-icon" id="sendScreenshot" title="Send screenshot">
                                <i class="fas fa-camera"></i>
                            </button>
                        </div>
                        <input 
                            type="text" 
                            id="chatInput" 
                            placeholder="Type your message here..."
                            autocomplete="off"
                        >
                        <button class="btn-primary" id="sendMessage">
                            <i class="fas fa-paper-plane"></i>
                        </button>
                    </div>
                    <div class="chat-actions">
                        <button class="btn-small" id="requestAdmin">
                            <i class="fas fa-user-tie"></i> Request Human Support
                        </button>
                        <button class="btn-small" id="endChat">
                            <i class="fas fa-sign-out-alt"></i> End Chat
                        </button>
                    </div>
                </div>
            </div>
            
            <div id="chatLauncher" class="chat-launcher">
                <div class="launcher-icon">
                    <i class="fas fa-headset"></i>
                    <span class="notification-badge" id="notificationBadge">0</span>
                </div>
            </div>
        `;
        
        document.body.insertAdjacentHTML('beforeend', chatHTML);
        
        // Add styles
        this.addChatStyles();
    }
    
    addChatStyles() {
        const styles = `
            <style>
                .support-chat-container {
                    position: fixed;
                    bottom: 100px;
                    right: 30px;
                    width: 400px;
                    height: 600px;
                    background: white;
                    border-radius: 12px;
                    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
                    display: flex;
                    flex-direction: column;
                    z-index: 10000;
                    overflow: hidden;
                    transition: all 0.3s ease;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                }
                
                .support-chat-container.minimized {
                    height: 60px;
                    width: 300px;
                }
                
                .support-chat-container.hidden {
                    display: none;
                }
                
                .chat-header {
                    background: linear-gradient(135deg, #0086ca, #0069a0);
                    color: white;
                    padding: 15px 20px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                }
                
                .chat-header-info {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                }
                
                .chat-header-info i {
                    font-size: 24px;
                }
                
                .chat-header-info h3 {
                    margin: 0;
                    font-size: 16px;
                    font-weight: 600;
                }
                
                .chat-status {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 12px;
                    opacity: 0.9;
                }
                
                .status-indicator {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                }
                
                .status-indicator.online {
                    background: #4CAF50;
                    animation: pulse 2s infinite;
                }
                
                .status-indicator.offline {
                    background: #f44336;
                }
                
                .status-indicator.away {
                    background: #ff9800;
                }
                
                .chat-header-actions {
                    display: flex;
                    gap: 8px;
                }
                
                .btn-icon {
                    background: rgba(255, 255, 255, 0.1);
                    border: none;
                    color: white;
                    width: 32px;
                    height: 32px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: all 0.2s ease;
                }
                
                .btn-icon:hover {
                    background: rgba(255, 255, 255, 0.2);
                    transform: scale(1.1);
                }
                
                .chat-body {
                    flex: 1;
                    overflow-y: auto;
                    padding: 20px;
                    background: #f8f9fa;
                    display: flex;
                    flex-direction: column;
                }
                
                .chat-messages {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                }
                
                .message-bubble {
                    max-width: 80%;
                    padding: 12px 16px;
                    border-radius: 18px;
                    position: relative;
                    animation: fadeIn 0.3s ease;
                }
                
                .message-bubble.user {
                    align-self: flex-end;
                    background: #0086ca;
                    color: white;
                    border-bottom-right-radius: 4px;
                }
                
                .message-bubble.ai {
                    align-self: flex-start;
                    background: white;
                    color: #333;
                    border: 1px solid #e0e0e0;
                    border-bottom-left-radius: 4px;
                    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
                }
                
                .message-bubble.admin {
                    align-self: flex-start;
                    background: linear-gradient(135deg, #4CAF50, #45a049);
                    color: white;
                    border-bottom-left-radius: 4px;
                }
                
                .message-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 6px;
                    font-size: 12px;
                }
                
                .message-content {
                    font-size: 14px;
                    line-height: 1.5;
                }
                
                .message-content ul {
                    margin: 8px 0;
                    padding-left: 20px;
                }
                
                .message-content li {
                    margin-bottom: 4px;
                }
                
                .message-time {
                    opacity: 0.8;
                    font-size: 11px;
                }
                
                .typing-indicator {
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    padding: 12px;
                    background: white;
                    border-radius: 18px;
                    border: 1px solid #e0e0e0;
                    align-self: flex-start;
                    margin-top: 10px;
                    opacity: 0;
                    transition: opacity 0.3s ease;
                }
                
                .typing-indicator.active {
                    opacity: 1;
                }
                
                .typing-dots {
                    display: flex;
                    gap: 4px;
                }
                
                .typing-dots span {
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    background: #666;
                    animation: typing 1.4s infinite ease-in-out;
                }
                
                .typing-dots span:nth-child(1) { animation-delay: -0.32s; }
                .typing-dots span:nth-child(2) { animation-delay: -0.16s; }
                
                .chat-footer {
                    padding: 16px;
                    border-top: 1px solid #e0e0e0;
                    background: white;
                }
                
                .chat-input-container {
                    display: flex;
                    gap: 10px;
                    margin-bottom: 12px;
                }
                
                .input-actions {
                    display: flex;
                    gap: 4px;
                }
                
                #chatInput {
                    flex: 1;
                    padding: 12px 16px;
                    border: 2px solid #e0e0e0;
                    border-radius: 24px;
                    font-size: 14px;
                    outline: none;
                    transition: border-color 0.3s ease;
                }
                
                #chatInput:focus {
                    border-color: #0086ca;
                }
                
                .chat-actions {
                    display: flex;
                    gap: 8px;
                    justify-content: center;
                }
                
                .btn-small {
                    padding: 8px 16px;
                    border: none;
                    border-radius: 20px;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                
                .btn-primary {
                    background: #0086ca;
                    color: white;
                }
                
                .btn-primary:hover {
                    background: #0069a0;
                    transform: translateY(-1px);
                }
                
                .btn-secondary {
                    background: #6c757d;
                    color: white;
                }
                
                .btn-secondary:hover {
                    background: #5a6268;
                }
                
                .chat-launcher {
                    position: fixed;
                    bottom: 30px;
                    right: 30px;
                    width: 60px;
                    height: 60px;
                    background: linear-gradient(135deg, #0086ca, #0069a0);
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    box-shadow: 0 6px 20px rgba(0, 134, 202, 0.4);
                    z-index: 9999;
                    transition: all 0.3s ease;
                }
                
                .chat-launcher:hover {
                    transform: scale(1.1) rotate(5deg);
                    box-shadow: 0 8px 25px rgba(0, 134, 202, 0.6);
                }
                
                .launcher-icon {
                    position: relative;
                    color: white;
                    font-size: 24px;
                }
                
                .notification-badge {
                    position: absolute;
                    top: -8px;
                    right: -8px;
                    background: #ff4757;
                    color: white;
                    font-size: 12px;
                    font-weight: bold;
                    min-width: 20px;
                    height: 20px;
                    border-radius: 10px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 0 6px;
                    animation: bounce 2s infinite;
                }
                
                .login-prompt {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    height: 100%;
                    padding: 40px;
                    text-align: center;
                }
                
                .login-prompt-content i {
                    font-size: 48px;
                    color: #0086ca;
                    margin-bottom: 20px;
                }
                
                .login-prompt-content h3 {
                    color: #333;
                    margin-bottom: 10px;
                }
                
                .login-prompt-content p {
                    color: #666;
                    margin-bottom: 20px;
                }
                
                .attachment-preview {
                    display: flex;
                    gap: 8px;
                    margin-top: 10px;
                    flex-wrap: wrap;
                }
                
                .attachment-item {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    padding: 8px 12px;
                    background: #f8f9fa;
                    border-radius: 6px;
                    font-size: 12px;
                }
                
                .attachment-item img {
                    width: 40px;
                    height: 40px;
                    object-fit: cover;
                    border-radius: 4px;
                }
                
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                
                @keyframes typing {
                    0%, 60%, 100% { transform: translateY(0); }
                    30% { transform: translateY(-8px); }
                }
                
                @keyframes pulse {
                    0% { opacity: 1; }
                    50% { opacity: 0.5; }
                    100% { opacity: 1; }
                }
                
                @keyframes bounce {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-5px); }
                }
                
                /* Responsive */
                @media (max-width: 768px) {
                    .support-chat-container {
                        width: 100%;
                        height: 100%;
                        bottom: 0;
                        right: 0;
                        border-radius: 0;
                    }
                    
                    .chat-launcher {
                        bottom: 20px;
                        right: 20px;
                    }
                }
            </style>
        `;
        
        document.head.insertAdjacentHTML('beforeend', styles);
    }
    
    setupEventListeners() {
        // Chat launcher
        document.getElementById('chatLauncher')?.addEventListener('click', () => {
            this.toggleChat();
        });
        
        // Minimize chat
        document.getElementById('minimizeChat')?.addEventListener('click', () => {
            this.minimizeChat();
        });
        
        // Close chat
        document.getElementById('closeChat')?.addEventListener('click', () => {
            this.hideChat();
        });
        
        // Send message
        document.getElementById('sendMessage')?.addEventListener('click', () => {
            this.sendUserMessage();
        });
        
        // Enter key to send
        document.getElementById('chatInput')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendUserMessage();
            }
        });
        
        // Request admin
        document.getElementById('requestAdmin')?.addEventListener('click', () => {
            this.requestHumanSupport();
        });
        
        // End chat
        document.getElementById('endChat')?.addEventListener('click', () => {
            this.endChat();
        });
        
        // Attach file
        document.getElementById('attachFile')?.addEventListener('click', () => {
            this.attachFile();
        });
        
        // Send screenshot
        document.getElementById('sendScreenshot')?.addEventListener('click', () => {
            this.captureScreenshot();
        });
    }
    
    toggleChat() {
        const chat = document.getElementById('supportChatContainer');
        const launcher = document.getElementById('chatLauncher');
        
        if (chat.classList.contains('hidden')) {
            chat.classList.remove('hidden');
            launcher.style.opacity = '0.5';
            this.resetNotificationBadge();
            this.scrollToBottom();
        } else {
            this.hideChat();
        }
    }
    
    hideChat() {
        const chat = document.getElementById('supportChatContainer');
        const launcher = document.getElementById('chatLauncher');
        
        chat.classList.add('hidden');
        launcher.style.opacity = '1';
    }
    
    minimizeChat() {
        const chat = document.getElementById('supportChatContainer');
        chat.classList.toggle('minimized');
        
        const minimizeBtn = document.getElementById('minimizeChat');
        if (chat.classList.contains('minimized')) {
            minimizeBtn.innerHTML = '<i class="fas fa-expand"></i>';
            minimizeBtn.title = 'Maximize';
        } else {
            minimizeBtn.innerHTML = '<i class="fas fa-minus"></i>';
            minimizeBtn.title = 'Minimize';
            this.scrollToBottom();
        }
    }
    
    async checkExistingTickets() {
        if (!this.uid) return;
        
        // Check for existing open tickets
        const { data: tickets } = await supabase
            .from('support_tickets')
            .select('*')
            .eq('user_id', this.uid)
            .in('status', ['open', 'ai_responding', 'awaiting_admin', 'admin_responding'])
            .order('created_at', { ascending: false })
            .limit(1);
            
        if (tickets && tickets.length > 0) {
            this.currentTicket = tickets[0];
            await this.loadTicketMessages();
        } else {
            // Create new ticket
            await this.createNewTicket();
        }
    }
    
    async createNewTicket() {
        const ticketData = {
            user_id: this.uid,
            user_name: this.user.full_name,
            user_email: this.user.email,
            subject: 'New Support Request',
            message: 'User initiated support chat',
            status: 'ai_responding',
            priority: 'medium',
            category: 'general'
        };
        
        const { data: ticket, error } = await supabase
            .from('support_tickets')
            .insert([ticketData])
            .select()
            .single();
            
        if (error) {
            console.error('Error creating ticket:', error);
            return;
        }
        
        this.currentTicket = ticket;
        
        // Send AI greeting
        await this.sendAIGreeting();
    }
    
    async sendAIGreeting() {
        if (this.aiInitialGreetingSent) return;
        
        const greeting = `Hello ${this.user.full_name}! I'm your Vsbil AI assistant. I'm here to help you with any questions about our invoice management system. What would you like to know today?`;
        
        await this.addMessage('ai', greeting);
        this.aiInitialGreetingSent = true;
    }
    
    async sendUserMessage() {
        const input = document.getElementById('chatInput');
        const message = input.value.trim();
        
        if (!message) return;
        
        // Add user message to chat
        await this.addMessage('user', message);
        
        // Clear input
        input.value = '';
        
        // Show typing indicator
        this.showTypingIndicator();
        
        // Process with AI
        setTimeout(async () => {
            await this.processWithAI(message);
            this.hideTypingIndicator();
        }, 1000);
    }
    
    async processWithAI(userMessage) {
        try {
            // Check if admin handoff is needed
            if (await this.needsAdminHandoff(userMessage)) {
                await this.escalateToAdmin(userMessage);
                return;
            }
            
            // Search knowledge base
            let aiResponse = await this.searchKnowledgeBase(userMessage);
            
            if (!aiResponse) {
                // Generate AI response
                aiResponse = await this.generateAIResponse(userMessage);
            }
            
            // Add AI response
            await this.addMessage('ai', aiResponse);
            
            // Update ticket with AI response
            await supabase
                .from('support_tickets')
                .update({
                    status: 'ai_responding',
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.currentTicket.id);
                
        } catch (error) {
            console.error('AI processing error:', error);
            await this.addMessage('ai', 'I apologize, but I encountered an error processing your request. Please try again or request human support.');
        }
    }
    
    async searchKnowledgeBase(query) {
        try {
            const { data: knowledge } = await supabase
                .from('support_knowledge')
                .select('question, answer')
                .textSearch('question', query)
                .or(`tags.cs.{${query.toLowerCase()}},category.eq.${this.detectCategory(query)}`)
                .order('usage_count', { ascending: false })
                .limit(3);
                
            if (knowledge && knowledge.length > 0) {
                // Update usage count
                await supabase
                    .from('support_knowledge')
                    .update({ usage_count: knowledge[0].usage_count + 1 })
                    .eq('id', knowledge[0].id);
                    
                return knowledge[0].answer;
            }
            
            return null;
        } catch (error) {
            console.error('Knowledge base search error:', error);
            return null;
        }
    }
    
    async generateAIResponse(userMessage) {
        // This is a simplified AI response generator
        // In production, you would integrate with an AI service like OpenAI
        
        const categories = {
            'invoice': 'I can help you with invoices! You can create new invoices by clicking the "Create Invoice" button. Need help with a specific invoice feature?',
            'payment': 'For payment-related questions, I can show you how to set up payment methods, view payment history, or troubleshoot payment issues.',
            'technical': 'If you\'re experiencing technical issues, try clearing your browser cache or using a different browser. Can you describe the specific problem?',
            'account': 'Account settings can be adjusted in your profile page. Are you looking to update your information, change password, or manage notifications?',
            'billing': 'Billing questions can be addressed in the billing section. You can view invoices, update payment methods, or change your subscription plan there.'
        };
        
        const category = this.detectCategory(userMessage);
        const defaultResponse = `I understand you're asking about "${userMessage}". While I'm an AI assistant, I recommend checking our help documentation for detailed information. Would you like me to guide you through specific steps or should I connect you with a human support agent?`;
        
        return categories[category] || defaultResponse;
    }
    
    detectCategory(message) {
        const lowerMessage = message.toLowerCase();
        
        if (lowerMessage.includes('invoice') || lowerMessage.includes('bill')) return 'invoice';
        if (lowerMessage.includes('payment') || lowerMessage.includes('pay') || lowerMessage.includes('money')) return 'payment';
        if (lowerMessage.includes('error') || lowerMessage.includes('bug') || lowerMessage.includes('not working')) return 'technical';
        if (lowerMessage.includes('account') || lowerMessage.includes('profile') || lowerMessage.includes('login')) return 'account';
        if (lowerMessage.includes('subscription') || lowerMessage.includes('plan') || lowerMessage.includes('price')) return 'billing';
        
        return 'general';
    }
    
    async needsAdminHandoff(userMessage) {
        // Check if message indicates need for human support
        const handoffKeywords = [
            'human', 'person', 'agent', 'representative', 'talk to someone',
            'manager', 'supervisor', 'escalate', 'real person',
            'not helping', 'useless', 'stupid', 'idiot'
        ];
        
        const lowerMessage = userMessage.toLowerCase();
        
        // Check for explicit requests
        if (handoffKeywords.some(keyword => lowerMessage.includes(keyword))) {
            return true;
        }
        
        // Check if AI has responded multiple times without resolution
        const { data: messages } = await supabase
            .from('support_messages')
            .select('sender_type')
            .eq('ticket_id', this.currentTicket.id)
            .order('created_at', { ascending: false })
            .limit(5);
            
        if (messages) {
            const aiResponses = messages.filter(m => m.sender_type === 'ai').length;
            return aiResponses >= 3;
        }
        
        return false;
    }
    
    async escalateToAdmin(userMessage) {
        // Update ticket status
        await supabase
            .from('support_tickets')
            .update({
                status: 'awaiting_admin',
                priority: 'high',
                updated_at: new Date().toISOString()
            })
            .eq('id', this.currentTicket.id);
            
        // Notify user
        await this.addMessage('ai', 'I\'m connecting you with a human support agent. One moment please...');
        
        // Find available admin
        const adminId = await this.findAvailableAdmin();
        
        if (adminId) {
            await this.assignToAdmin(adminId);
        }
    }
    
    async findAvailableAdmin() {
        const { data: admins } = await supabase
            .from('admin_support_assignments')
            .select('admin_id, current_chats, max_concurrent_chats')
            .eq('is_available', true)
            .order('current_chats', { ascending: true })
            .limit(1);
            
        if (admins && admins.length > 0) {
            const admin = admins[0];
            if (admin.current_chats < admin.max_concurrent_chats) {
                return admin.admin_id;
            }
        }
        
        return null;
    }
    
    async assignToAdmin(adminId) {
        // Update ticket with admin assignment
        await supabase
            .from('support_tickets')
            .update({
                assigned_admin_id: adminId,
                status: 'admin_responding',
                updated_at: new Date().toISOString()
            })
            .eq('id', this.currentTicket.id);
            
        // Update admin's current chat count
        await supabase.rpc('increment_admin_chats', { admin_id: adminId });
        
        // Notify admin (this would trigger a notification system)
        await this.notifyAdmin(adminId);
        
        // Notify user
        await this.addMessage('admin', 'Hi! This is a support agent. How can I help you today?');
    }
    
    async notifyAdmin(adminId) {
        // This would integrate with your notification system
        // For now, we'll create a notification in the database
        
        await supabase
            .from('notifications')
            .insert([{
                user_id: adminId,
                title: 'New Support Ticket Assigned',
                message: `Ticket #${this.currentTicket.id.substring(0, 8)} requires your attention`,
                type: 'support_ticket',
                data: { ticket_id: this.currentTicket.id },
                read: false
            }]);
    }
    
    async requestHumanSupport() {
        const userMessage = document.getElementById('chatInput').value || 'Requesting human support';
        await this.escalateToAdmin(userMessage);
    }
    
    async addMessage(senderType, message, attachments = []) {
        if (!this.currentTicket) return;
        
        // Add to database
        const { data: msg, error } = await supabase
            .from('support_messages')
            .insert([{
                ticket_id: this.currentTicket.id,
                sender_id: senderType === 'user' ? this.uid : null,
                sender_type: senderType,
                message: message,
                attachments: attachments
            }])
            .select()
            .single();
            
        if (error) {
            console.error('Error adding message:', error);
            return;
        }
        
        // Add to chat UI
        this.appendMessageToUI(senderType, message, attachments, msg.created_at);
        
        // Update notification badge if chat is minimized/hidden
        if (senderType !== 'user') {
            this.incrementNotificationBadge();
        }
        
        // Scroll to bottom
        this.scrollToBottom();
        
        return msg;
    }
    
    appendMessageToUI(senderType, message, attachments, timestamp) {
        const messagesContainer = document.getElementById('chatMessages');
        if (!messagesContainer) return;
        
        const time = new Date(timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        const senderName = senderType === 'user' ? 'You' :
                          senderType === 'ai' ? 'Vsbil AI Assistant' :
                          'Support Agent';
        
        const messageHTML = `
            <div class="message-bubble ${senderType}">
                <div class="message-header">
                    <strong>${senderName}</strong>
                    <span class="message-time">${time}</span>
                </div>
                <div class="message-content">${message}</div>
                ${attachments.length > 0 ? this.renderAttachments(attachments) : ''}
            </div>
        `;
        
        messagesContainer.insertAdjacentHTML('beforeend', messageHTML);
    }
    
    renderAttachments(attachments) {
        return `
            <div class="attachment-preview">
                ${attachments.map(att => `
                    <div class="attachment-item">
                        ${att.type.startsWith('image/') ? 
                            `<img src="${att.url}" alt="Attachment">` : 
                            `<i class="fas fa-file"></i>`
                        }
                        <span>${att.name}</span>
                    </div>
                `).join('')}
            </div>
        `;
    }
    
    async loadTicketMessages() {
        if (!this.currentTicket) return;
        
        const { data: messages } = await supabase
            .from('support_messages')
            .select('*')
            .eq('ticket_id', this.currentTicket.id)
            .order('created_at', { ascending: true });
            
        if (messages) {
            const messagesContainer = document.getElementById('chatMessages');
            messagesContainer.innerHTML = '';
            
            for (const msg of messages) {
                this.appendMessageToUI(msg.sender_type, msg.message, msg.attachments, msg.created_at);
            }
        }
        
        this.scrollToBottom();
    }
    
    showTypingIndicator() {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) {
            indicator.classList.add('active');
        }
    }
    
    hideTypingIndicator() {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) {
            indicator.classList.remove('active');
        }
    }
    
    scrollToBottom() {
        const chatBody = document.getElementById('chatBody');
        if (chatBody) {
            chatBody.scrollTop = chatBody.scrollHeight;
        }
    }
    
    incrementNotificationBadge() {
        const chat = document.getElementById('supportChatContainer');
        if (chat.classList.contains('hidden') || chat.classList.contains('minimized')) {
            this.unreadMessages++;
            const badge = document.getElementById('notificationBadge');
            if (badge) {
                badge.textContent = this.unreadMessages;
                badge.style.display = 'flex';
            }
        }
    }
    
    resetNotificationBadge() {
        this.unreadMessages = 0;
        const badge = document.getElementById('notificationBadge');
        if (badge) {
            badge.textContent = '0';
            badge.style.display = 'none';
        }
    }
    
    async attachFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = 'image/*,.pdf,.doc,.docx,.txt';
        
        input.onchange = async (e) => {
            const files = Array.from(e.target.files);
            
            // Upload files
            const attachments = await this.uploadAttachments(files);
            
            // Add message with attachments
            if (attachments.length > 0) {
                const message = `Attached ${attachments.length} file(s)`;
                await this.addMessage('user', message, attachments);
            }
        };
        
        input.click();
    }
    
    async uploadAttachments(files) {
        const attachments = [];
        
        for (const file of files) {
            if (file.size > 10 * 1024 * 1024) { // 10MB limit
                alert(`File ${file.name} is too large. Maximum size is 10MB.`);
                continue;
            }
            
            const fileExt = file.name.split('.').pop();
            const fileName = `support/${this.uid}/${Date.now()}_${Math.random().toString(36).substr(2, 9)}.${fileExt}`;
            const filePath = `attachments/${fileName}`;
            
            try {
                const { error: uploadError } = await supabase.storage
                    .from('media')
                    .upload(filePath, file);
                    
                if (uploadError) throw uploadError;
                
                const { data: { publicUrl } } = supabase.storage
                    .from('media')
                    .getPublicUrl(filePath);
                    
                attachments.push({
                    name: file.name,
                    type: file.type,
                    size: file.size,
                    url: publicUrl,
                    uploaded_at: new Date().toISOString()
                });
            } catch (error) {
                console.error('Error uploading attachment:', error);
            }
        }
        
        return attachments;
    }
    
    async captureScreenshot() {
        // This is a simplified screenshot function
        // In production, use a proper screenshot library
        
        alert('Screenshot feature would open here. In production, this would use html2canvas or similar library.');
        
        // Example implementation:
        /*
        import html2canvas from 'html2canvas';
        
        const canvas = await html2canvas(document.body);
        const screenshot = canvas.toDataURL('image/png');
        
        // Upload screenshot
        const blob = await fetch(screenshot).then(r => r.blob());
        const file = new File([blob], 'screenshot.png', { type: 'image/png' });
        
        const attachments = await this.uploadAttachments([file]);
        if (attachments.length > 0) {
            await this.addMessage('user', 'Screenshot attached', attachments);
        }
        */
    }
    
    async endChat() {
        if (!this.currentTicket) return;
        
        const confirmEnd = confirm('Are you sure you want to end this chat? The conversation will be saved for future reference.');
        
        if (confirmEnd) {
            // Update ticket status
            await supabase
                .from('support_tickets')
                .update({
                    status: 'resolved',
                    resolved_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                })
                .eq('id', this.currentTicket.id);
            
            // Add closing message
            await this.addMessage('ai', 'Thank you for contacting Vsbil Support. If you have more questions later, feel free to start a new chat. Have a great day!');
            
            // Close chat window
            setTimeout(() => {
                this.hideChat();
            }, 2000);
        }
    }
    
    async checkAdminStatus() {
        // Check if any admins are online
        const { data: admins } = await supabase
            .from('admin_support_assignments')
            .select('admin_id')
            .eq('is_available', true)
            .limit(1);
            
        this.adminOnline = admins && admins.length > 0;
        this.updateStatusIndicator();
    }
    
    updateStatusIndicator() {
        const statusEl = document.getElementById('chatStatus');
        if (!statusEl) return;
        
        const indicator = statusEl.querySelector('.status-indicator');
        const text = statusEl.querySelector('.status-text');
        
        if (this.adminOnline) {
            indicator.className = 'status-indicator online';
            text.textContent = 'Support online • Fast response';
        } else if (this.aiEnabled) {
            indicator.className = 'status-indicator online';
            text.textContent = 'AI Assistant online';
        } else {
            indicator.className = 'status-indicator away';
            text.textContent = 'Away • Responses may be delayed';
        }
    }
    
    setupRealtime() {
        // Subscribe to new messages
        supabase
            .channel('support-messages')
            .on('postgres_changes', 
                { 
                    event: 'INSERT', 
                    schema: 'public', 
                    table: 'support_messages',
                    filter: `ticket_id=eq.${this.currentTicket?.id}`
                }, 
                (payload) => {
                    // Handle new message
                    if (payload.new.sender_type !== 'user') {
                        this.appendMessageToUI(
                            payload.new.sender_type,
                            payload.new.message,
                            payload.new.attachments,
                            payload.new.created_at
                        );
                        this.incrementNotificationBadge();
                        this.scrollToBottom();
                    }
                }
            )
            .subscribe();
            
        // Subscribe to ticket updates
        supabase
            .channel('support-tickets')
            .on('postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'support_tickets',
                    filter: `id=eq.${this.currentTicket?.id}`
                },
                (payload) => {
                    // Handle ticket status changes
                    if (payload.new.assigned_admin_id) {
                        this.showAdminAssigned(payload.new.assigned_admin_id);
                    }
                }
            )
            .subscribe();
    }
    
    async showAdminAssigned(adminId) {
        // Get admin details
        const { data: admin } = await supabase
            .from('users')
            .select('full_name')
            .eq('id', adminId)
            .single();
            
        if (admin) {
            await this.addMessage('ai', `${admin.full_name} has joined the chat and will assist you shortly.`);
        }
    }
    
    updateUI() {
        // Update chat based on current state
        this.updateStatusIndicator();
        
        // Show/hide request admin button based on status
        const requestBtn = document.getElementById('requestAdmin');
        if (requestBtn) {
            requestBtn.style.display = this.currentTicket?.status === 'ai_responding' ? 'flex' : 'none';
        }
    }
}

// Initialize chat when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.supportChat = new VsbilSupportChat();
});