// Order matters: the web UI wraps ipcMain before the app registers any handler.
import './webRemoteBootstrap';
import './index';
