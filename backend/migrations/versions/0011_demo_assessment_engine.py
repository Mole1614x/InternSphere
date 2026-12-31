"""Department MCQ banks, timed immutable attempts and admin edits.

Revision ID: 0011_demo_assessment_engine
Revises: 0010_final_client_closure
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision="0011_demo_assessment_engine"
down_revision="0010_final_client_closure"
branch_labels=None
depends_on=None

BANKS={
    "artificial_intelligence": [
        ("What does a validation set help estimate?",["Generalization to unseen data","Training data storage","GPU memory address","The number of database rows"],0),
        ("Which technique helps reduce overfitting?",["Train only on one sample","Regularization","Remove all features blindly","Increase label leakage"],1),
        ("In supervised learning, what is a label?",["A network port","A random seed","The target value to predict","A filesystem permission"],2),
        ("Which metric measures the fraction of predicted positives that are actually positive?",["Recall","Mean absolute error","Accuracy always","Precision"],3),
        ("Why separate test data from training data?",["To estimate generalization without training leakage","To maximize duplicate rows","To avoid calculating metrics","To change the task after training"],0),
    ],
    "chip_design": [
        ("What does a flip-flop store?",["An analog voltage indefinitely","One bit of state","An entire netlist","A timing constraint file"],1),
        ("Which HDL is commonly used for digital circuit design?",["HTML","SQL","Verilog","CSS"],2),
        ("What is setup time?",["Minimum time data must be stable before a clock edge","Time to open a simulator","Delay after reset only","Clock frequency in MHz"],0),
        ("Which gate outputs 1 only when both inputs are 1?",["OR","XOR","NOT","AND"],3),
        ("What does RTL describe?",["The transistor fabrication chemistry","Register transfers and combinational logic","A graphical website layout","The output of a compiler linker"],1),
    ],
    "quantum_computing": [
        ("What is the basic unit of quantum information?",["Byte","Packet","Qubit","Register file"],2),
        ("Which gate creates an equal superposition from |0>?",["Hadamard","Pauli Z","Identity","SWAP alone"],0),
        ("What does measurement in the computational basis return?",["Every amplitude at once","A classical outcome sampled by probabilities","The exact unknown state","Only a global phase"],1),
        ("Which two-qubit gate flips the target when its control is |1>?",["Hadamard","Phase","Identity","Controlled-NOT"],3),
        ("What distinguishes a normalized quantum state?",["Its amplitude magnitudes squared sum to one","All amplitudes are integers","It must always be entangled","It has no probability"],0),
    ],
    "data_science": [
        ("What is a common method for handling missing numeric values?",["Delete the database","Median imputation","Rename every column","Convert all values to text"],1),
        ("Which plot is suited to examining two numeric variables?",["Pie chart","Calendar view","Scatter plot","Text table only"],2),
        ("What does a classification confusion matrix summarize?",["Predicted vs actual classes","CPU utilization","Feature names only","SQL execution plans"],0),
        ("Which algorithm is primarily used for clustering?",["Linear regression","Naive Bayes","Logistic regression","K-means"],3),
        ("Which split helps evaluate a model on unseen observations?",["Train/test split","Sorting alphabetically","Repeating training samples","Replacing labels with predictions"],0),
    ],
    "data_analytics": [
        ("Which SQL clause groups rows for aggregate calculations?",["ORDER BY","WHERE","GROUP BY","LIMIT"],2),
        ("What does a KPI represent?",["A network protocol","A measurable indicator of performance","An encrypted password","A file format"],1),
        ("Which visualization is usually appropriate for a chronological trend?",["Line chart","Unordered pie chart","Logo","Random scatter with no time axis"],0),
        ("What does an INNER JOIN return?",["All rows of both tables regardless of match","Rows only from the right table","Rows with no matches","Rows satisfying the join condition"],3),
        ("Why validate source data before reporting?",["To reduce errors and misleading conclusions","To delete every outlier automatically","To hide missing values","To increase dashboard animation"],0),
    ],
    "business_development": [
        ("What is a qualified lead?",["Any anonymous website request","A prospect meeting relevant fit and interest criteria","A completed invoice only","A product defect"],1),
        ("What is a value proposition?",["A list of random features","A tax filing","The benefit a solution provides to its target customer","An employee attendance log"],2),
        ("Which metric measures the share of leads becoming customers?",["Conversion rate","Server uptime","Page load time","Inventory count"],0),
        ("What is a useful first step before a prospect meeting?",["Send an invoice with no agreement","Promise unsupported features","Ignore their industry","Research the prospect and clarify needs"],3),
        ("Why track a sales pipeline?",["To monitor opportunities and follow-up stages","To store source code","To compute hardware timing","To remove customer communication"],0),
    ],
}

def upgrade():
    op.create_table("demo_assessment_templates",
        sa.Column("id",sa.Integer(),sa.Identity(),primary_key=True),
        sa.Column("department_id",sa.Integer(),sa.ForeignKey("departments.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("sequence",sa.Integer(),nullable=False),sa.Column("title",sa.String(180),nullable=False),
        sa.Column("duration_seconds",sa.Integer(),nullable=False),sa.Column("version",sa.Integer(),server_default=sa.text("1"),nullable=False),
        sa.Column("updated_by_id",sa.Integer(),sa.ForeignKey("users.id",ondelete="RESTRICT")),
        sa.Column("created_at",sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False),
        sa.Column("updated_at",sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False),
        sa.UniqueConstraint("department_id","sequence",name="uq_demo_assessment_department_sequence"),
        sa.CheckConstraint("sequence >= 0 AND version > 0",name=op.f("ck_demo_assessment_templates_valid_version")),
        sa.CheckConstraint("duration_seconds BETWEEN 60 AND 10800",name=op.f("ck_demo_assessment_templates_valid_duration")))
    op.create_index("ix_demo_assessment_templates_updated_by","demo_assessment_templates",["updated_by_id"])
    op.create_table("demo_assessment_questions",
        sa.Column("id",sa.Integer(),sa.Identity(),primary_key=True),
        sa.Column("template_id",sa.Integer(),sa.ForeignKey("demo_assessment_templates.id",ondelete="CASCADE"),nullable=False),
        sa.Column("position",sa.Integer(),nullable=False),sa.Column("prompt",sa.Text(),nullable=False),
        sa.Column("options",postgresql.JSONB(),nullable=False),sa.Column("correct_index",sa.Integer(),nullable=False),
        sa.UniqueConstraint("template_id","position",name="uq_demo_question_position"),
        sa.CheckConstraint("position >= 0 AND correct_index >= 0 AND correct_index < jsonb_array_length(options)",name=op.f("ck_demo_assessment_questions_valid_answer")),
        sa.CheckConstraint("jsonb_array_length(options) BETWEEN 2 AND 6",name=op.f("ck_demo_assessment_questions_valid_options")))
    op.create_table("demo_assessment_changes",
        sa.Column("id",sa.Integer(),sa.Identity(),primary_key=True),
        sa.Column("template_id",sa.Integer(),sa.ForeignKey("demo_assessment_templates.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("actor_id",sa.Integer(),sa.ForeignKey("users.id",ondelete="RESTRICT"),nullable=False),
        sa.Column("version",sa.Integer(),nullable=False),sa.Column("changes",postgresql.JSONB(),nullable=False),
        sa.Column("created_at",sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False))
    op.create_index("ix_demo_assessment_changes_template","demo_assessment_changes",["template_id","id"])
    op.create_index("ix_demo_assessment_changes_actor","demo_assessment_changes",["actor_id"])
    op.add_column("assessment_attempts",sa.Column("demo_template_id",sa.Integer(),sa.ForeignKey("demo_assessment_templates.id",ondelete="RESTRICT")))
    op.add_column("assessment_attempts",sa.Column("demo_template_version",sa.Integer()))
    op.add_column("assessment_attempts",sa.Column("demo_title",sa.String(180)))
    op.add_column("assessment_attempts",sa.Column("demo_deadline_at",sa.DateTime(timezone=True)))
    op.add_column("assessment_attempts",sa.Column("demo_questions",postgresql.JSONB(none_as_null=True)))
    op.add_column("assessment_attempts",sa.Column("demo_answers",postgresql.JSONB(none_as_null=True)))
    op.drop_constraint(op.f("ck_assessment_attempts_valid_demo_score"),"assessment_attempts",type_="check")
    op.create_check_constraint(op.f("ck_assessment_attempts_valid_demo_score"),"assessment_attempts","demo_score IS NULL OR (provider_mode = 'demo' AND demo_score BETWEEN 0 AND COALESCE(jsonb_array_length(demo_questions),3))")
    op.create_check_constraint(op.f("ck_assessment_attempts_valid_demo_snapshot"),"assessment_attempts","demo_questions IS NULL OR (provider_mode = 'demo' AND demo_deadline_at IS NOT NULL AND demo_deadline_at > launched_at AND demo_template_id IS NOT NULL AND demo_template_version > 0 AND demo_answers IS NOT NULL AND jsonb_array_length(demo_questions) BETWEEN 1 AND 60 AND jsonb_array_length(demo_answers) = jsonb_array_length(demo_questions))")
    op.create_index("ix_assessment_attempts_demo_expiry","assessment_attempts",["demo_deadline_at"],postgresql_where=sa.text("status = 'in_progress' AND provider_mode = 'demo' AND demo_deadline_at IS NOT NULL"))
    op.create_index("ix_assessment_attempts_demo_template","assessment_attempts",["demo_template_id"])
    db=op.get_bind()
    for code,questions in BANKS.items():
        template=db.execute(sa.text("INSERT INTO demo_assessment_templates (department_id,sequence,title,duration_seconds) SELECT id,0,name || ' — demonstration assessment',900 FROM departments WHERE code=:code RETURNING id"),{"code":code}).scalar_one_or_none()
        if template is not None:
            q=sa.table("demo_assessment_questions",sa.column("template_id",sa.Integer()),sa.column("position",sa.Integer()),sa.column("prompt",sa.Text()),sa.column("options",postgresql.JSONB()),sa.column("correct_index",sa.Integer()))
            op.bulk_insert(q,[dict(template_id=template,position=i,prompt=prompt,options=options,correct_index=answer) for i,(prompt,options,answer) in enumerate(questions)])
    # Backend-only database access; no anonymous/client-side database policies.
    for table in ("demo_assessment_templates","demo_assessment_questions","demo_assessment_changes"):
        op.execute(sa.text("ALTER TABLE "+table+" ENABLE ROW LEVEL SECURITY"))

def downgrade():
    db=op.get_bind()
    if db.execute(sa.text("SELECT EXISTS(SELECT 1 FROM assessment_attempts WHERE demo_questions IS NOT NULL) OR EXISTS(SELECT 1 FROM demo_assessment_changes)")).scalar():
        raise RuntimeError("Downgrade would erase assessment configuration or timed attempts. Restore compatible application instead.")
    op.drop_index("ix_assessment_attempts_demo_template",table_name="assessment_attempts")
    op.drop_index("ix_assessment_attempts_demo_expiry",table_name="assessment_attempts")
    op.drop_constraint(op.f("ck_assessment_attempts_valid_demo_snapshot"),"assessment_attempts",type_="check")
    op.drop_constraint(op.f("ck_assessment_attempts_valid_demo_score"),"assessment_attempts",type_="check")
    op.create_check_constraint(op.f("ck_assessment_attempts_valid_demo_score"),"assessment_attempts","demo_score IS NULL OR (provider_mode = 'demo' AND demo_score BETWEEN 0 AND 3)")
    for name in ("demo_answers","demo_questions","demo_deadline_at","demo_title","demo_template_version","demo_template_id"):
        op.drop_column("assessment_attempts",name)
    op.drop_table("demo_assessment_changes")
    op.drop_table("demo_assessment_questions")
    op.drop_table("demo_assessment_templates")
