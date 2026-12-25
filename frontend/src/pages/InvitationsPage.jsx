import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Download,
  FileArchive,
  FileText,
  Eye,
  Pencil,
  Trash2,
  Image as ImageIcon,
  Plus,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { apiRequest, downloadFile, fetchProtectedImageUrl } from '../lib/api';
import ModalDialog from '../components/ModalDialog';

export default function InvitationsPage() {
  const [technicians, setTechnicians] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [bulkBusy, setBulkBusy] = useState('');
  const [singleBusyId, setSingleBusyId] = useState('');
  const [message, setMessage] = useState(null);

  // Preview dialog
  const [previewTech, setPreviewTech] = useState(null);
  const [previewImgUrl, setPreviewImgUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  // Edit dialog
  const [editTech, setEditTech] = useState(null);
  const [editName, setEditName] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Add single technician dialog
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newDesignation, setNewDesignation] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newArea, setNewArea] = useState('');
  const [addSaving, setAddSaving] = useState(false);

  // Template preview modal
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateSampleName, setTemplateSampleName] = useState('MR. AYYASAMY');
  const [templateImgUrl, setTemplateImgUrl] = useState('');
  const [templateLoading, setTemplateLoading] = useState(false);

  // Delete confirmation dialog
  const [deleteTech, setDeleteTech] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadTechnicians = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      const data = await apiRequest(`/api/technicians?${params.toString()}`);
      setTechnicians(data.technicians || []);
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Failed to load invitations.' });
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(loadTechnicians, 150);
    return () => clearTimeout(t);
  }, [loadTechnicians]);

  const openPreview = async (tech) => {
    setPreviewTech(tech);
    setPreviewLoading(true);
    if (previewImgUrl) {
      URL.revokeObjectURL(previewImgUrl);
      setPreviewImgUrl('');
    }
    try {
      const url = await fetchProtectedImageUrl(`/api/invitations/${tech.id}/png?t=${Date.now()}`);
      setPreviewImgUrl(url);
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Could not load invitation preview.' });
    } finally {
      setPreviewLoading(false);
    }
  };

  const closePreview = () => {
    setPreviewTech(null);
    if (previewImgUrl) {
      URL.revokeObjectURL(previewImgUrl);
      setPreviewImgUrl('');
    }
  };

  const handleBulkZip = async () => {
    setMessage(null);
    setBulkBusy('zip');
    try {
      await downloadFile('/api/invitations/zip', 'Mahendra_Technician_Meet_Invitations.zip');
      setMessage({ type: 'success', text: 'Downloaded ZIP archive with all personalized invitations.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBulkBusy('');
    }
  };

  const handleBulkPdf = async () => {
    setMessage(null);
    setBulkBusy('pdf');
    try {
      await downloadFile('/api/invitations/pdf', 'Mahendra_Technician_Meet_All_Invitations.pdf');
      setMessage({ type: 'success', text: 'Downloaded combined PDF containing all personalized invitations.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBulkBusy('');
    }
  };

  const handleSingleDownload = async (tech, format) => {
    setMessage(null);
    setSingleBusyId(`${tech.id}-${format}`);
    try {
      const endpoint =
        format === 'png'
          ? `/api/invitations/${tech.id}/png?download=1`
          : `/api/invitations/${tech.id}/pdf`;
      await downloadFile(endpoint, `${tech.registrationId}_${tech.name}.${format}`);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setSingleBusyId('');
    }
  };

  const loadTemplateSample = async (nameOverride) => {
    setTemplateLoading(true);
    if (templateImgUrl) {
      URL.revokeObjectURL(templateImgUrl);
      setTemplateImgUrl('');
    }
    try {
      const sample = (nameOverride !== undefined ? nameOverride : templateSampleName) || 'MR. AYYASAMY';
      const url = await fetchProtectedImageUrl(
        `/api/invitations/template/sample?name=${encodeURIComponent(sample)}&v=${Date.now()}`
      );
      setTemplateImgUrl(url);
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Could not load template preview.' });
    } finally {
      setTemplateLoading(false);
    }
  };

  const openTemplatePreview = () => {
    setTemplateOpen(true);
    loadTemplateSample(templateSampleName);
  };

  const closeTemplatePreview = () => {
    setTemplateOpen(false);
    if (templateImgUrl) {
      URL.revokeObjectURL(templateImgUrl);
      setTemplateImgUrl('');
    }
  };

  const openEdit = (tech) => {
    setEditTech(tech);
    setEditName(tech.name);
    setEditCompany(tech.companyName || '');
    setEditDesignation(tech.designation || '');
    setEditEmail(tech.email || '');
    setEditPhone(tech.phone || '');
    setEditArea(tech.area || '');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTech) return;
    setEditSaving(true);
    setMessage(null);
    try {
      await apiRequest(`/api/technicians/${editTech.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          companyName: editCompany,
          designation: editDesignation,
          email: editEmail,
          phone: editPhone,
          area: editArea,
        }),
      });
      setEditTech(null);
      setMessage({
        type: 'success',
        text: 'Updated guest details. Their invitation image will reflect changes automatically.',
      });
      await loadTechnicians();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setEditSaving(false);
    }
  };

  const handleAddSingle = async (e) => {
    e.preventDefault();
    setAddSaving(true);
    setMessage(null);
    try {
      await apiRequest('/api/technicians', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          companyName: newCompany,
          designation: newDesignation,
          email: newEmail,
          phone: newPhone,
          area: newArea,
        }),
      });
      setNewName('');
      setNewCompany('');
      setNewDesignation('');
      setNewEmail('');
      setNewPhone('');
      setNewArea('');
      setAddOpen(false);
      setMessage({ type: 'success', text: 'Added guest and generated their unique QR invitation using the new template.' });
      await loadTechnicians();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setAddSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTech) return;
    setDeleting(true);
    setMessage(null);
    try {
      await apiRequest(`/api/technicians/${deleteTech.id}`, { method: 'DELETE' });
      setDeleteTech(null);
      setMessage({ type: 'success', text: 'Technician record deleted.' });
      await loadTechnicians();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Personalized QR Invitations
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Every invitation uses your exact original Mahendra &amp; Co. master template with only the Name and unique QR Code inserted.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={openTemplatePreview}
            className="inline-flex items-center gap-2 rounded-xl border border-brand-600 bg-brand-50 hover:bg-brand-100 px-3.5 py-2.5 text-sm font-semibold text-brand-800 transition"
          >
            <Eye className="h-4 w-4" />
            Preview Template
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition"
          >
            <Plus className="h-4 w-4" />
            Add Guest
          </button>
          <button
            type="button"
            disabled={!!bulkBusy || technicians.length === 0}
            onClick={handleBulkZip}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition"
          >
            {bulkBusy === 'zip' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileArchive className="h-4 w-4" />
            )}
            {bulkBusy === 'zip' ? 'Building ZIP...' : 'Download All (ZIP)'}
          </button>
          <button
            type="button"
            disabled={!!bulkBusy || technicians.length === 0}
            onClick={handleBulkPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition"
          >
            {bulkBusy === 'pdf' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            {bulkBusy === 'pdf' ? 'Building PDF...' : 'Combined PDF'}
          </button>
        </div>
      </div>

      {message && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium border ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Search bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200/80 p-4 shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, company, Reg ID, email, or phone..."
            aria-label="Search invitations"
            className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
          />
        </div>
        <div className="text-sm font-semibold text-slate-600">
          Showing <span className="text-slate-900">{technicians.length}</span> invitation
          {technicians.length === 1 ? '' : 's'}
        </div>
      </div>

      {/* List Table */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-slate-200 w-16">#</th>
                <th className="px-4 py-3 border-b border-slate-200 w-32">Reg ID</th>
                <th className="px-4 py-3 border-b border-slate-200">Technician Name</th>
                <th className="px-4 py-3 border-b border-slate-200 hidden md:table-cell">Status</th>
                <th className="px-4 py-3 border-b border-slate-200 text-right">Invitation Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                    Loading invitations...
                  </td>
                </tr>
              ) : technicians.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                    No invitations found. Import your Excel file or click &ldquo;Add One&rdquo; above.
                  </td>
                </tr>
              ) : (
                technicians.map((tech) => (
                  <tr key={tech.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {String(tech.sequenceNumber).padStart(3, '0')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-brand-800 whitespace-nowrap">
                      {tech.registrationId}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div>{tech.name}</div>
                      {(tech.companyName || tech.designation || tech.phone || tech.email || tech.area) && (
                        <div className="text-xs font-normal text-slate-500">
                          {[tech.companyName, tech.designation, tech.phone, tech.email, tech.area]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          tech.attendanceStatus === 'PRESENT'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {tech.attendanceStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openPreview(tech)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </button>
                        <button
                          type="button"
                          disabled={singleBusyId === `${tech.id}-png`}
                          onClick={() => handleSingleDownload(tech, 'png')}
                          className="inline-flex items-center gap-1 rounded-lg bg-brand-50 border border-brand-200 hover:bg-brand-100 px-2.5 py-1.5 text-xs font-semibold text-brand-800 transition"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                          PNG
                        </button>
                        <button
                          type="button"
                          disabled={singleBusyId === `${tech.id}-pdf`}
                          onClick={() => handleSingleDownload(tech, 'pdf')}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold text-white transition"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(tech)}
                          aria-label={`Edit ${tech.name}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTech(tech)}
                          aria-label={`Delete ${tech.name}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Invitation Modal */}
      <ModalDialog
        open={Boolean(previewTech)}
        onClose={closePreview}
        titleId="preview-invitation-title"
        title={
          previewTech
            ? `${previewTech.name} (${previewTech.registrationId})`
            : 'Invitation Preview'
        }
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center min-h-[380px] overflow-hidden p-2">
            {previewLoading ? (
              <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
                <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
                Rendering personalized invitation from master template...
              </div>
            ) : previewImgUrl ? (
              <img
                src={previewImgUrl}
                alt={`Personalized invitation for ${previewTech?.name}`}
                className="max-h-[65vh] w-auto rounded-lg shadow-md"
              />
            ) : null}
          </div>
          {previewTech && (
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => handleSingleDownload(previewTech, 'png')}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold"
              >
                <ImageIcon className="h-4 w-4" />
                Download PNG
              </button>
              <button
                type="button"
                onClick={() => handleSingleDownload(previewTech, 'pdf')}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-sm font-semibold"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </button>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Edit Guest Modal */}
      <ModalDialog
        open={Boolean(editTech)}
        onClose={() => setEditTech(null)}
        titleId="edit-tech-title"
        title="Edit Guest Details"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="edit-name" className="block text-sm font-semibold text-slate-700 mb-1">
              Guest Name *
            </label>
            <input
              id="edit-name"
              type="text"
              required
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="edit-company" className="block text-sm font-semibold text-slate-700 mb-1">
                Company Name
              </label>
              <input
                id="edit-company"
                type="text"
                value={editCompany}
                onChange={(e) => setEditCompany(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="edit-designation" className="block text-sm font-semibold text-slate-700 mb-1">
                Designation
              </label>
              <input
                id="edit-designation"
                type="text"
                value={editDesignation}
                onChange={(e) => setEditDesignation(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="edit-phone" className="block text-sm font-semibold text-slate-700 mb-1">
                Mobile / Phone
              </label>
              <input
                id="edit-phone"
                type="text"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="edit-email" className="block text-sm font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                id="edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
          </div>
          <div>
            <label htmlFor="edit-area" className="block text-sm font-semibold text-slate-700 mb-1">
              Area / City
            </label>
            <input
              id="edit-area"
              type="text"
              value={editArea}
              onChange={(e) => setEditArea(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTech(null)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={editSaving}
              className="rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
            >
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Single Guest Modal */}
      <ModalDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        titleId="add-tech-title"
        title="Add New Guest"
      >
        <form onSubmit={handleAddSingle} className="space-y-4">
          <div>
            <label htmlFor="new-name" className="block text-sm font-semibold text-slate-700 mb-1">
              Guest Name *
            </label>
            <input
              id="new-name"
              type="text"
              required
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., MR. AYYASAMY"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-company" className="block text-sm font-semibold text-slate-700 mb-1">
                Company Name
              </label>
              <input
                id="new-company"
                type="text"
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="new-designation" className="block text-sm font-semibold text-slate-700 mb-1">
                Designation
              </label>
              <input
                id="new-designation"
                type="text"
                value={newDesignation}
                onChange={(e) => setNewDesignation(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="new-phone" className="block text-sm font-semibold text-slate-700 mb-1">
                Mobile / Phone
              </label>
              <input
                id="new-phone"
                type="text"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label htmlFor="new-email" className="block text-sm font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                id="new-email"
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-area" className="block text-sm font-semibold text-slate-700 mb-1">
              Area / City
            </label>
            <input
              id="new-area"
              type="text"
              value={newArea}
              onChange={(e) => setNewArea(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addSaving}
              className="rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
            >
              {addSaving ? 'Adding...' : 'Add & Generate QR'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* New Master Template Preview Modal */}
      <ModalDialog
        open={templateOpen}
        onClose={closeTemplatePreview}
        titleId="template-preview-title"
        title="New Master Invitation Template Preview"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={templateSampleName}
              onChange={(e) => setTemplateSampleName(e.target.value)}
              placeholder="Try any sample guest name..."
              aria-label="Sample guest name"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
            <button
              type="button"
              disabled={templateLoading}
              onClick={() => loadTemplateSample(templateSampleName)}
              className="rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
            >
              Render Sample
            </button>
          </div>
          <div className="rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center min-h-[380px] overflow-hidden p-2">
            {templateLoading ? (
              <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
                <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
                Rendering preview from new template...
              </div>
            ) : templateImgUrl ? (
              <img
                src={templateImgUrl}
                alt="Preview of new master invitation template"
                className="max-h-[65vh] w-auto rounded-lg shadow-md"
              />
            ) : null}
          </div>
          <p className="text-xs text-slate-500 text-center">
            This template is applied permanently to all existing and upcoming guest invitations.
          </p>
        </div>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTech)}
        onClose={() => setDeleteTech(null)}
        titleId="delete-tech-title"
        title="Delete Technician?"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to delete{' '}
            <strong className="text-slate-900">{deleteTech?.name}</strong> (
            <span className="font-mono">{deleteTech?.registrationId}</span>)? Their QR code will
            immediately become invalid.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => setDeleteTech(null)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white px-4 py-2 text-sm font-semibold"
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
