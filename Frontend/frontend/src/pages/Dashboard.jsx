import { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import './Dashboard.css';

export default function Dashboard() {
	const { user, logout, login } = useAuth();
	const [documents, setDocuments] = useState([]);
	const [loading, setLoading] = useState(true);
	const [uploading, setUploading] = useState(false);
	const [error, setError] = useState('');
	const [selectedFile, setSelectedFile] = useState(null);

	useEffect(() => {
		fetchDocuments();
	}, []);

	useEffect(() => {
		const storedToken = localStorage.getItem('token');
		if (!user && storedToken) {
			(async () => {
				try {
					const res = await api.get('/auth/me');
					if (res.data?.user) {
						login(res.data.user, storedToken);
					}
				} catch (err) {
					console.error('No se pudo obtener usuario:', err);
				}
			})();
		}
	}, [user, login]);

	const fetchDocuments = async () => {
		try {
			setLoading(true);
			const response = await api.get('/documents');
			setDocuments(response.data);
		} catch (err) {
			setError('Error al cargar documentos');
			console.error(err);
		} finally {
			setLoading(false);
		}
	};

	const handleFileSelect = (e) => {
		setSelectedFile(e.target.files[0]);
	};

	const handleUpload = async (e) => {
		e.preventDefault();
		if (!selectedFile) {
			setError('Por favor selecciona un archivo');
			return;
		}

		setUploading(true);
		setError('');

		try {
			const formData = new FormData();
			formData.append('document', selectedFile);

			const response = await api.post('/documents', formData, {
				headers: { 'Content-Type': 'multipart/form-data' },
			});

			setDocuments([response.data, ...documents]);
			setSelectedFile(null);
		} catch (err) {
			setError(err.response?.data?.error || 'Error al subir el documento');
		} finally {
			setUploading(false);
		}
	};

	const handleSignDocument = async (documentId) => {
		try {
			setError('');
			await api.post('/signatures/sign', { documentId });
			setDocuments((prev) => prev.map((d) => (
				Number(d.id) === Number(documentId) ? { ...d, has_signature: 1 } : d
			)));
			alert('Documento firmado exitosamente');
			fetchDocuments();
		} catch (err) {
			setError(err.response?.data?.error || 'Error al firmar el documento');
		}
	};

	const isDocumentSigned = (doc) => {
		const value = doc?.has_signature;
		return value === true || value === 1 || value === '1' || Number(value) === 1;
	};

	const handleViewDocument = (doc) => {
		(async () => {
			try {
				const key = window.prompt('Introduce la llave privada para ver el documento:');
				if (!key) return;

				const response = await api.post(`/documents/${doc.id}/view`, { key }, { responseType: 'blob' });
				const blob = new Blob([response.data], {
					type: response.headers['content-type'] || 'application/octet-stream'
				});
				const url = window.URL.createObjectURL(blob);
				window.open(url, '_blank', 'noopener,noreferrer');
			} catch (err) {
				const msg = await extractBlobError(err, 'No se pudo abrir el documento');
				setError(msg);
			}
		})();
	};

	const handleDeleteDocument = async (documentId) => {
		if (!window.confirm('¿Seguro que deseas eliminar este documento? Esta acción no se puede deshacer.')) return;
		try {
			await api.delete(`/documents/${documentId}`);
			setDocuments((prev) => prev.filter((d) => Number(d.id) !== Number(documentId)));
		} catch (err) {
			setError(err.response?.data?.error || 'Error al eliminar el documento');
		}
	};

	const extractBlobError = async (err, fallback) => {
		const data = err?.response?.data;
		if (data instanceof Blob) {
			try {
				const text = await data.text();
				const parsed = JSON.parse(text);
				return parsed?.error || fallback;
			} catch (_e) {
				return fallback;
			}
		}
		return err?.response?.data?.error || fallback;
	};

	const handleDownloadPrivateKey = async (documentId) => {
		try {
			const response = await api.get(`/signatures/document/${documentId}/private-key`, {
				responseType: 'blob',
			});

			const blob = new Blob([response.data]);
			const url = window.URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;

			const disposition = response.headers['content-disposition'];
			let filename = `private_key_${documentId}.pem`;
			if (disposition) {
				const match = disposition.match(/filename="?([^";]+)"?/);
				if (match) filename = match[1];
			}

			a.download = filename;
			document.body.appendChild(a);
			a.click();
			a.remove();
			window.URL.revokeObjectURL(url);
		} catch (err) {
			const msg = await extractBlobError(err, 'No se pudo descargar la llave privada');
			setError(msg);
		}
	};

	return (
		<div className="dashboard-container">
			<div className="dashboard-header">
				<h1>Documentos - Firma Electrónica</h1>
				<div className="user-info">
					<span>{user?.full_name || user?.email}</span>
					<button onClick={logout} className="logout-btn">Cerrar Sesión</button>
				</div>
				{!user && (
					<div className="debug-info" style={{marginTop:8, color:'#c33'}}>
						<p>No se encontró `user` en contexto.</p>
						<p>Token en localStorage: {localStorage.getItem('token') ? 'SI' : 'NO'}</p>
						<p>Objeto `user` en localStorage: {localStorage.getItem('user') ? 'SI' : 'NO'}</p>
					</div>
				)}
			</div>

			<div className="dashboard-content">
				<div className="upload-section">
					<h2>Subir Documento</h2>
					{error && <div className="error">{error}</div>}
					<form onSubmit={handleUpload}>
						<div className="file-input-wrapper">
							<input
								type="file"
								id="fileInput"
								onChange={handleFileSelect}
								accept=".pdf,.doc,.docx,.txt"
							/>
							<label htmlFor="fileInput">
								{selectedFile ? selectedFile.name : 'Selecciona un archivo'}
							</label>
						</div>
						<button type="submit" disabled={uploading || !selectedFile}>
							{uploading ? 'Subiendo...' : 'Subir Documento'}
						</button>
					</form>
				</div>

				<div className="documents-section">
					<h2>Mis Documentos</h2>
					{loading ? (
						<p>Cargando documentos...</p>
					) : documents.length === 0 ? (
						<p>No hay documentos aún</p>
					) : (
						<div className="documents-list">
							{documents.map((doc) => (
								<div key={doc.id} className="document-card">
									<div className="doc-info">
										<h3>{doc.original_name}</h3>
										<p className="doc-date">
											Subido: {new Date(doc.created_at).toLocaleDateString()}
										</p>
										{!isDocumentSigned(doc) && (
											<p className="doc-status">Sin firma: primero firma para habilitar la descarga de llave</p>
										)}
										{isDocumentSigned(doc) && (
											<p className="doc-status" style={{ color: '#166534' }}>Firmado: ya puedes descargar la llave</p>
										)}
									</div>
									<div className="doc-actions">
										<button
											onClick={() => handleSignDocument(doc.id)}
											className="action-btn sign-btn"
										>
											Firmar
										</button>

										<button
											onClick={() => handleViewDocument(doc)}
											className="action-btn view-btn"
										>
											Ver
										</button>

										<button
											onClick={() => handleDownloadPrivateKey(doc.id)}
											className="action-btn key-btn"
											disabled={!isDocumentSigned(doc)}
										>
											Descargar llave
										</button>

										<button
											onClick={() => handleDeleteDocument(doc.id)}
											className="action-btn delete-btn"
										>
											Borrar
										</button>
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

