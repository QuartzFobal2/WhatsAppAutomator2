# WhatsApp Automation Desktop Application

A professional desktop application for automating WhatsApp messaging with features like message scheduling, contact filtering, and batch messaging.

## Features

- ✅ **QR Code Authentication**: Secure WhatsApp connection via QR code scanning
- ✅ **Message Sets**: Create and save reusable message templates
- ✅ **Batch Messaging**: Send messages to multiple contacts simultaneously
- ✅ **Scheduled Messages**: Schedule messages to be sent at specific times
- ✅ **Contact Filtering**: Filter contacts by last message, sender, and time range
- ✅ **Message Queue**: Track sent, pending, and failed messages
- ✅ **Daily Message Limits**: Configurable daily message limits to prevent spam
- ✅ **Rate Limiting**: Automatic delays between messages to avoid detection
- ✅ **Data Persistence**: All message sets and scheduled messages are saved to database
- ✅ **Error Handling**: Comprehensive error handling and logging
- ✅ **Professional UI**: Modern, responsive interface built with React and Tailwind CSS

## Prerequisites

- Node.js 18+ and npm
- Windows, macOS, or Linux

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd "WhatsAppAutomator v0.2"
```

2. Install dependencies:
```bash
npm install
```

## Development

To run the application in development mode:

```bash
npm run electron:dev
```

This will:
- Start the Vite dev server on port 5000
- Launch Electron with hot-reload enabled
- Open developer tools automatically

## Building

To build the application for production:

```bash
npm run electron:build
```

The built application will be in the `release` directory.

To create a directory with the built application (without installer):

```bash
npm run electron:pack
```

## Usage

### 1. Connect WhatsApp

1. Launch the application
2. Click on "Connection" in the sidebar
3. Scan the QR code with your WhatsApp mobile app
4. Wait for the connection to be established

### 2. Create Message Sets

1. Navigate to "Message Sets" in the sidebar
2. Click "New Message Set"
3. Add messages (text, images, videos, files)
4. Give your message set a name
5. Click "Save"

Message sets are automatically saved to the database and persist between sessions.

### 3. Send Messages

1. Select a message set from the sidebar
2. Use the contact filter to select which contacts to message
3. Preview contacts and chat history
4. Click "Send to X contacts"
5. Choose to send immediately or schedule for later

### 4. Schedule Messages

1. When sending messages, choose "Schedule" instead of "Send Now"
2. Select a date and time
3. Messages will be automatically sent at the scheduled time

### 5. View Message Queue

1. Navigate to "Message Queue" in the sidebar
2. View all sent, pending, and failed messages
3. Track scheduled message status

## Configuration

The application stores settings in Electron's user data directory. You can configure:

- **Daily Message Limit**: Maximum messages per day (default: 1000)
- **Message Delay**: Random delay between messages in milliseconds (default: 2000-5000ms)
- **Contacts Limit**: Maximum number of contacts to load (default: 100)

Settings are persisted using `electron-store` and can be accessed via the settings API.

## Database

The application uses SQLite (via `better-sqlite3`) to store:

- Message sets
- Scheduled messages
- Send logs
- Application settings

The database is located in the Electron user data directory:
- **Windows**: `%APPDATA%\whatsapp-automation\`
- **macOS**: `~/Library/Application Support/whatsapp-automation/`
- **Linux**: `~/.config/whatsapp-automation/`

### Database Migrations

The application includes a migration system that automatically updates the database schema when needed. Migrations are versioned and tracked in the `schema_migrations` table.

- Migrations run automatically on app startup
- Schema version is tracked and updated incrementally
- See `MIGRATIONS_GUIDE.md` for details on adding new migrations

## Architecture

### Frontend
- **React 18** with TypeScript
- **Vite** for build tooling
- **Tailwind CSS** for styling
- **Radix UI** components
- **TanStack Query** for data fetching

### Backend
- **Electron** for desktop application
- **whatsapp-web.js** for WhatsApp integration
- **SQLite** for data persistence
- **electron-log** for logging

**Note:** This is a desktop-only application. No web server is required - Electron loads files directly in production, and Vite runs standalone in development.

### IPC Communication

The application uses Electron's IPC (Inter-Process Communication) for secure communication between the renderer and main processes:

- `whatsapp:*` - WhatsApp operations
- `messageSets:*` - Message set operations
- `settings:*` - Settings operations

## Security

- Context isolation enabled
- Node integration disabled in renderer
- Secure IPC communication via preload script
- Local authentication data stored securely

## Error Handling

The application includes comprehensive error handling:

- Network errors are caught and displayed to users
- Daily message limits prevent spam
- Failed messages are logged and can be retried
- Scheduled messages with errors are marked and can be retried

## Logging

Logs are stored in:
- **Windows**: `%APPDATA%\whatsapp-automation\logs\`
- **macOS**: `~/Library/Logs/whatsapp-automation/`
- **Linux**: `~/.config/whatsapp-automation/logs/`

## Troubleshooting

### QR Code Not Appearing
- Ensure you have an active internet connection
- Check that WhatsApp Web is not already connected on another device
- Try restarting the application

### Messages Not Sending
- Check your daily message limit
- Verify WhatsApp connection is active
- Check the logs for detailed error messages

### Database Errors
- Ensure the application has write permissions in the user data directory
- Check disk space availability

## Development Scripts

- `npm run dev` - Start Vite dev server (for development)
- `npm run build` - Build for production
- `npm run electron:dev` - Run Electron in development mode (starts Vite + Electron)
- `npm run electron:build` - Build Electron app
- `npm run check` - Type check TypeScript
- `npm run lint` - Run ESLint
- `npm run format` - Format code with Prettier
- `npm test` - Run tests

## License

MIT

## Version

v1.0.0 - Enterprise Ready Release

### What's New in v1.0.0

- ✅ **Enterprise Features**: Backup, restore, and export functionality
- ✅ **Security Enhancements**: Input validation, path sanitization, secure file handling
- ✅ **Error Handling**: Comprehensive error handling throughout the application
- ✅ **Auto-Backup**: Automatic database backups with configurable intervals
- ✅ **Windows Compatibility**: Fixed all Windows-specific issues
- ✅ **Performance Optimizations**: Improved database queries and memory management
- ✅ **Production Ready**: Enhanced build configuration for distribution
- ✅ **Data Validation**: All user inputs are validated and sanitized
- ✅ **Enterprise Distribution**: Ready for professional deployment

## Support

For issues and feature requests, please open an issue on the repository.

