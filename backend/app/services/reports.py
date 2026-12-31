"""Generate bounded reports in memory; spreadsheet cells never evaluate user content."""
from io import BytesIO, StringIO
import csv
from datetime import date, datetime
from xml.sax.saxutils import escape
from fastapi import HTTPException
from fastapi.responses import Response
from app.services.analytics import summaries

TYPES=("attendance","work","tasks","assessments","projects","intern","department","completion")
FORMATS=("csv","xlsx","pdf")
MAX_EXPORT_ROWS=10000

def safe(value):
    if value is None: return ""
    if isinstance(value,(date,datetime)): return value.isoformat()
    if isinstance(value,str) and (value.lstrip().startswith(("=","+","-","@")) or value.startswith(("\t","\r","\n"))):
        return "'"+value
    return value

def table(data,kind):
    records=data["records"]
    if kind in ("attendance","work"):
        columns=["intern_name","attendance_date","attendance_status","productive_seconds","break_seconds","target_seconds","final"]
        rows=records["attendance"]
    elif kind=="tasks":
        columns=["intern_name","title","date","deadline","status","overdue","completed_at"];rows=records[kind]
    elif kind=="assessments":
        columns=["intern_name","title","date","status","score","provider","demo_excluded"];rows=records[kind]
    elif kind=="projects":
        columns=["intern_name","title","assigned_on","date","status","submitted_versions","completed_at"];rows=records[kind]
    elif kind in ("intern","completion"):
        columns=["name","department","joining_date","end_date","total_days","current_day","remaining_days","progress_percentage","internship_status","active"]
        rows=data["profiles"]
        if kind=="intern":
            columns+=["attendance_percentage","attendance_coverage","productive_seconds","average_scheduled_day_seconds","average_recorded_day_seconds","pending_tasks","task_completion","assessment_completion","average_score","project_completion"]
            groups={}
            for key,items in records.items():
                for item in items:groups.setdefault(item["intern_user_id"],{"attendance":[],"tasks":[],"assessments":[],"projects":[]})[key].append(item)
            expanded=[]
            for profile in rows:
                g=groups.get(profile["id"],{"attendance":[],"tasks":[],"assessments":[],"projects":[]})
                m=summaries(g["attendance"],g["tasks"],g["assessments"],g["projects"])
                expanded.append(profile|dict(attendance_percentage=m["attendance"]["attendance_percentage"],attendance_coverage=m["attendance"]["attendance_coverage"],
                    productive_seconds=m["attendance"]["productive_seconds"],average_scheduled_day_seconds=m["attendance"]["average_scheduled_day_seconds"],average_recorded_day_seconds=m["attendance"]["average_recorded_day_seconds"],pending_tasks=m["tasks"]["pending_status"],task_completion=m["tasks"]["completion_percentage"],assessment_completion=m["assessments"]["completion_percentage"],
                    average_score=m["assessments"]["average_percentage"],project_completion=m["projects"]["completion_percentage"]))
            rows=expanded
    elif kind=="department":
        columns=["name","total","active","active_accounts","inactive_accounts","attendance_percentage","attendance_coverage","productive_seconds","average_per_intern_seconds","average_scheduled_day_seconds","average_recorded_day_seconds","pending_tasks","task_completion","assessment_completion","project_completion"]
        rows=[dict(name=d["name"],total=d["total"],active=d["active"],active_accounts=d["active_accounts"],inactive_accounts=d["inactive_accounts"],attendance_percentage=d["attendance"]["attendance_percentage"],
                   attendance_coverage=d["attendance"]["attendance_coverage"],productive_seconds=d["attendance"]["productive_seconds"],average_per_intern_seconds=d["attendance"]["average_per_intern_seconds"],average_scheduled_day_seconds=d["attendance"]["average_scheduled_day_seconds"],average_recorded_day_seconds=d["attendance"]["average_recorded_day_seconds"],pending_tasks=d["tasks"]["pending_status"],
                   task_completion=d["tasks"]["completion_percentage"],assessment_completion=d["assessments"]["completion_percentage"],
                   project_completion=d["projects"]["completion_percentage"]) for d in data["departments"]]
    else: raise HTTPException(422,"Unsupported report type.")
    if len(rows)>MAX_EXPORT_ROWS: raise HTTPException(422,"Narrow this report to 10,000 records or fewer.")
    return columns,[[safe(r.get(k)) for k in columns] for r in rows]

def summary_rows(data):
    return [["Reporting period",str(data["start"])+" to "+str(data["end"])],["Organization timezone",data["timezone"]],
            ["Assessment score provenance",data["score_provider"]]]+[[section+" / "+k,safe(v)] for section,m in data["summary"].items() for k,v in m.items()]

def generate(data,kind,format):
    columns,rows=table(data,kind)
    if format=="csv":
        buffer=StringIO(newline="")
        writer=csv.writer(buffer);writer.writerow(columns);writer.writerows(rows)
        raw=buffer.getvalue().encode("utf-8-sig");media="text/csv; charset=utf-8"
    elif format=="xlsx":
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
        from openpyxl.utils import get_column_letter
        wb=Workbook();ws=wb.active;ws.title="Records";ws.append(columns)
        for row in rows: ws.append(row)
        summary=wb.create_sheet("Summary");summary.append(["Metric","Value"])
        for row in summary_rows(data):summary.append(row)
        for sheet in wb:
            sheet.freeze_panes="A2";sheet.auto_filter.ref=sheet.dimensions
            for cell in sheet[1]: cell.font=Font(bold=True,color="FFFFFF");cell.fill=PatternFill("solid",fgColor="087E8B")
            for i in range(1,sheet.max_column+1):sheet.column_dimensions[get_column_letter(i)].width=25
        buffer=BytesIO();wb.save(buffer);raw=buffer.getvalue();media="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    elif format=="pdf":
        if len(rows)>1000: raise HTTPException(422,"PDF is limited to 1,000 records; use CSV or Excel.")
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4,landscape
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, LongTable, TableStyle
        from datetime import timezone
        buffer=BytesIO();doc=SimpleDocTemplate(buffer,pagesize=landscape(A4),leftMargin=25,rightMargin=25,topMargin=30,bottomMargin=30)
        styles=getSampleStyleSheet();small=styles["BodyText"];small.fontSize=8;small.leading=10
        def p(v):return Paragraph(escape(str(v)).replace("\n","<br/>"),small)
        def grid(header,data_rows):
            t=LongTable([[p(v) for v in header]]+[[p(v) for v in row] for row in data_rows],repeatRows=1,
                        colWidths=[doc.width/len(header)]*len(header))
            t.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.HexColor("#cceef1")),("VALIGN",(0,0),(-1,-1),"TOP"),("GRID",(0,0),(-1,-1),0.25,colors.lightgrey)]));return t
        story=[Paragraph("InternSphere · "+kind.title()+" report",styles["Title"]),
               Paragraph("Generated "+datetime.now(timezone.utc).isoformat(),small),Spacer(1,10),
               grid(["Metric","Value"],summary_rows(data)),Spacer(1,12),grid(columns,rows)]
        def footer(canvas,doc):canvas.setFont("Helvetica",8);canvas.drawRightString(doc.pagesize[0]-25,15,f"InternSphere · Page {doc.page}")
        doc.build(story,onFirstPage=footer,onLaterPages=footer);raw=buffer.getvalue();media="application/pdf"
    else: raise HTTPException(422,"Unsupported report format.")
    return Response(raw,media_type=media,headers={"Content-Disposition":f'attachment; filename="intersphere-{kind}-{data["start"]}.{format}"',
                    "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})
